const express = require('express');
const router = express.Router();
const { GoogleGenerativeAI } = require('@google/generative-ai');
const Flow = require('../models/Flow');
const auth = require('../middleware/auth');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Ensure uploads directory exists
const uploadDir = path.join(__dirname, '../public/uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const storageProvider = require('../utils/storageProvider');

// POST upload media for flows
router.post('/upload', auth, storageProvider('flows_media', { fileFilter: storageProvider.whatsappRegularMediaFilter }).single('file'), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

        const publicUrl = req.file.publicUrl;

        res.json({ 
            url: publicUrl,
            filename: req.file.filename || req.file.key,
            originalName: req.file.originalname,
            size: req.file.size
        });
    } catch (err) {
        console.error('Flow Upload Error:', err);
        res.status(500).json({ error: 'Failed to upload media' });
    }
});

const FlowExecutionLog = require('../models/FlowExecutionLog');
const { Op, Sequelize } = require('sequelize');
const { sequelize } = require('../config/database');

// GET flow analytics/stats for the Reports page
router.get('/stats', auth, async (req, res) => {
    try {
        const userId = req.user.id;
        const { range = '30d' } = req.query;

        // Calculate date range
        const now = new Date();
        const start = new Date();
        if (range === '1d') start.setDate(now.getDate() - 1);
        else if (range === '7d') start.setDate(now.getDate() - 7);
        else if (range === '3m') start.setMonth(now.getMonth() - 3);
        else start.setDate(now.getDate() - 30); // default 30d
        start.setHours(0, 0, 0, 0);

        // Totals in SQL (plan section 2, Phase 3). Before 13 Dec 2026 every flow (with its full node and
        // edge JSON) and every run log in the range (all columns) were loaded and counted in code.
        // Same figures; days are UTC calendar days, as toISOString gave.
        const allFlows = await Flow.findAll({
            where: { userId },
            attributes: ['id', 'name', 'triggerKeyword', 'isAny', 'isActive', 'createdAt',
                [sequelize.literal(`CASE WHEN json_typeof("nodes") = 'array' THEN json_array_length("nodes") ELSE 0 END`), 'nodeCount']],
            order: [['createdAt', 'DESC']],
            raw: true
        });
        const span = { userId, start, now };
        const inRange = `"userId" = :userId AND "createdAt" BETWEEN :start AND :now`;
        const perFlowRows = await sequelize.query(`
            SELECT "flowId", COUNT(*)::int AS "triggered",
                   COUNT(*) FILTER (WHERE "status" = 'completed')::int AS "completed",
                   COUNT(*) FILTER (WHERE "status" = 'dropped')::int AS "dropped",
                   COUNT(DISTINCT "contactId")::int AS "uniqueContacts",
                   COALESCE(SUM(COALESCE("nodesExecuted", 0)), 0)::int AS "nodesSum",
                   MAX("createdAt") AS "lastTriggered"
              FROM "FlowExecutionLogs" WHERE ${inRange} GROUP BY "flowId"`,
            { replacements: span, type: sequelize.QueryTypes.SELECT });
        const perFlow = Object.fromEntries(perFlowRows.map(r => [r.flowId, r]));

        // Build per-flow stats
        const flowStats = allFlows.map(flow => {
            const st = perFlow[flow.id] || {};
            const triggered = st.triggered || 0;
            const completed = st.completed || 0;
            const completionRate = triggered > 0 ? Math.round((completed / triggered) * 100) : 0;
            const avgNodes = triggered > 0 ? Math.round((st.nodesSum || 0) / triggered) : 0;

            return {
                id: flow.id,
                name: flow.name,
                triggerKeyword: flow.triggerKeyword,
                isAny: flow.isAny,
                isActive: flow.isActive,
                nodeCount: Number(flow.nodeCount) || 0,
                createdAt: flow.createdAt,
                // Analytics
                triggered,
                completed,
                dropped: st.dropped || 0,
                uniqueContacts: st.uniqueContacts || 0,
                completionRate,
                avgNodes,
                lastTriggered: st.lastTriggered || null
            };
        });

        // Aggregate summary (every run log of the account in the range, as before)
        const [tot] = await sequelize.query(`
            SELECT COUNT(*)::int AS "totalTriggers",
                   COUNT(*) FILTER (WHERE "status" = 'completed')::int AS "totalCompleted",
                   COUNT(*) FILTER (WHERE "status" = 'dropped')::int AS "totalDropped",
                   COUNT(DISTINCT "contactId")::int AS "totalUniqueContacts"
              FROM "FlowExecutionLogs" WHERE ${inRange}`,
            { replacements: span, type: sequelize.QueryTypes.SELECT });
        const { totalTriggers, totalCompleted, totalDropped, totalUniqueContacts } = tot;
        const overallCompletionRate = totalTriggers > 0 ? Math.round((totalCompleted / totalTriggers) * 100) : 0;
        const activeFlowsCount = allFlows.filter(f => f.isActive).length;

        // Daily trigger volume for chart (last N days)
        const dailyMap = {};
        const dayCount = range === '1d' ? 1 : range === '7d' ? 7 : range === '3m' ? 90 : 30;
        for (let i = 0; i < dayCount; i++) {
            const d = new Date();
            d.setDate(d.getDate() - (dayCount - 1 - i));
            const key = d.toISOString().split('T')[0];
            dailyMap[key] = {
                date: key,
                label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
                triggers: 0,
                completed: 0
            };
        }
        const dayRows = await sequelize.query(`
            SELECT to_char("createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS "day", COUNT(*)::int AS "triggers",
                   COUNT(*) FILTER (WHERE "status" = 'completed')::int AS "completed"
              FROM "FlowExecutionLogs" WHERE ${inRange} GROUP BY 1`,
            { replacements: span, type: sequelize.QueryTypes.SELECT });
        for (const r of dayRows) {
            if (dailyMap[r.day]) {
                dailyMap[r.day].triggers += r.triggers;
                dailyMap[r.day].completed += r.completed;
            }
        }
        const dailyData = Object.values(dailyMap);

        res.json({
            summary: {
                totalTriggers,
                totalCompleted,
                totalDropped,
                totalUniqueContacts,
                overallCompletionRate,
                activeFlowsCount,
                totalFlows: allFlows.length
            },
            flows: flowStats,
            dailyData
        });
    } catch (err) {
        console.error('Fetch Flow Stats Error:', err);
        res.status(500).json({ error: 'Failed to fetch flow stats' });
    }
});

// POST generate flowbot via AI
router.post('/generate-ai', auth, async (req, res) => {
    try {
        const { prompt } = req.body;
        if (!prompt) return res.status(400).json({ error: 'Prompt is required' });

        const User = require('../models/User');
        const SystemConfig = require('../models/SystemConfig');
        const user = await User.findByPk(req.user.id);
        if (!user) return res.status(404).json({ error: 'User not found' });

        if (user.aiTokenBalance <= 0) {
            return res.status(402).json({ error: 'Insufficient AI tokens. Please top up your balance.' });
        }

        const sysConfig = await SystemConfig.getCachedConfig();
        const multiplier = sysConfig?.settings?.aiTokenMultipliers?.ai_flowbot_builder ?? 5;

        const { runAi } = require('../utils/aiRunner');

        const { tag, parseJsonLoose } = require('../utils/aiPrompts');
        const { FLOW_SYSTEM_PROMPT, FLOW_SCHEMA, cleanFlowDraft } = require('../utils/aiFlowDraft');

        const { text: replyRaw } = await runAi(sysConfig, FLOW_SYSTEM_PROMPT, tag('request', String(prompt).slice(0, 3000)),
            { temperature: 0.3, maxOutputTokens: 6144 }, { thinking: 'medium', jsonSchema: FLOW_SCHEMA, label: 'flow_builder' });

        let flowData;
        try {
            // Node fields matched to what FlowRunner reads, links checked, nodes laid out (utils/aiFlowDraft.js)
            const cleaned = cleanFlowDraft(parseJsonLoose(replyRaw));
            if (cleaned.dropped.length) console.warn('[Flows AI] dropped from the draft:', cleaned.dropped.join(', '));
            if (cleaned.nodes.length < 2) throw new Error('Draft has no steps');
            flowData = { nodes: cleaned.nodes, edges: cleaned.edges };
        } catch(e) {
            console.error("Failed to use Gemini output:", e.message, replyRaw);
            return res.status(500).json({ error: 'AI generated invalid structure. Please try again with more detail.' });
        }

        // Calculate Cost (fixed estimate since we use REST API, not SDK token counter)
        const actualTokens = 1000; // conservative estimate for flow generation
        const finalCost = Math.max(1, Math.ceil((actualTokens / 100) * multiplier));

        // Deduct and Log
        await user.decrement('aiTokenBalance', { by: finalCost });
        const newBal = (user.aiTokenBalance - finalCost);

        try {
            const AiTokenLog = require('../models/AiTokenLog');
            await AiTokenLog.create({
                userId: req.user.id,
                feature: 'ai_flowbot_builder',
                tokensUsed: finalCost,
                balanceAfter: Math.max(0, newBal)
            });
        } catch (logErr) {
            console.warn('[FLOW AI] Failed to write AiTokenLog:', logErr.message);
        }

        res.json({
            flow: flowData,
            tokensDeducted: finalCost,
            newBalance: Math.max(0, newBal)
        });
    } catch (err) {
        console.error('Flow AI Generation Error:', err);
        res.status(500).json({ error: 'Failed to generate flow with AI.' });
    }
});

// GET all flows for user — returns { flows, limit, used }
router.get('/', auth, async (req, res) => {
    try {
        const User = require('../models/User');
        const Plan = require('../models/Plan');

        const flows = await Flow.findAll({
            where: { userId: req.user.id },
            order: [['createdAt', 'DESC']]
        });

        // Determine plan-based limit for the calling user
        const user = await User.findByPk(req.user.id);
        const { resolvePlanForUser } = require('../services/accountPlan');
        const userPlan = await resolvePlanForUser(user);
        const flowLimit = userPlan ? (userPlan.flowLimit ?? 5) : 5;

        res.json({ flows, limit: flowLimit, used: flows.length });
    } catch (err) {
        console.error('Fetch Flows Error:', err);
        res.status(500).json({ error: 'Failed to fetch flows' });
    }
});

// GET single flow
router.get('/:id', auth, async (req, res) => {
    try {
        const flow = await Flow.findOne({
            where: { id: req.params.id, userId: req.user.id }
        });
        if (!flow) {
            return res.status(404).json({ error: 'Flow not found' });
        }
        res.json(flow);
    } catch (err) {
        console.error('Fetch Flow Error:', err);
        res.status(500).json({ error: 'Failed to fetch flow' });
    }
});

// POST create new flow
router.post('/', auth, async (req, res) => {
    try {
        const { name, triggerKeyword, isAny, nodes, edges } = req.body;

        // Basic validation
        if (!nodes || !Array.isArray(nodes)) {
            return res.status(400).json({ error: 'Nodes array is required' });
        }

        // ── Plan-based FlowBot limit enforcement ──
        const User = require('../models/User');
        const Plan = require('../models/Plan');
        const user = await User.findByPk(req.user.id);
        const { resolvePlanForUser } = require('../services/accountPlan');
        const userPlan = await resolvePlanForUser(user);
        const flowLimit = userPlan ? (userPlan.flowLimit ?? 5) : 5;

        if (flowLimit > 0) { // 0 = unlimited
            const currentCount = await Flow.count({ where: { userId: req.user.id } });
            if (currentCount >= flowLimit) {
                return res.status(403).json({
                    error: `FlowBot limit reached. Your plan allows a maximum of ${flowLimit} flow${flowLimit !== 1 ? 's' : ''}. Please upgrade your plan to create more.`,
                    limitReached: true,
                    limit: flowLimit,
                    used: currentCount
                });
            }
        }

        const flow = await Flow.create({
            userId: req.user.id,
            name: name || 'Untitled Flow',
            triggerKeyword: triggerKeyword ? triggerKeyword.trim().toLowerCase() : null,
            isAny: isAny || false,
            nodes,
            edges: edges || [],
            isActive: false // Always start inactive
        });

        res.status(201).json(flow);
    } catch (err) {
        console.error('Create Flow Error:', err);
        res.status(500).json({ error: 'Failed to create flow' });
    }
});

// PUT update flow
router.put('/:id', auth, async (req, res) => {
    try {
        const { name, triggerKeyword, isAny, nodes, edges, isActive } = req.body;

        const flow = await Flow.findOne({
            where: { id: req.params.id, userId: req.user.id }
        });

        if (!flow) {
            return res.status(404).json({ error: 'Flow not found' });
        }

        if (name !== undefined) flow.name = name;
        if (triggerKeyword !== undefined) flow.triggerKeyword = triggerKeyword ? triggerKeyword.trim().toLowerCase() : null;
        if (isAny !== undefined) flow.isAny = isAny;
        if (nodes !== undefined) flow.nodes = nodes;
        if (edges !== undefined) flow.edges = edges;
        if (isActive !== undefined) flow.isActive = isActive;

        await flow.save();
        res.json(flow);
    } catch (err) {
        console.error('Update Flow Error:', err);
        res.status(500).json({ error: 'Failed to update flow' });
    }
});

// DELETE flow
router.delete('/:id', auth, async (req, res) => {
    try {
        const result = await Flow.destroy({
            where: { id: req.params.id, userId: req.user.id }
        });
        
        if (result === 0) {
            return res.status(404).json({ error: 'Flow not found' });
        }
        
        res.json({ success: true, message: 'Flow deleted forever' });
    } catch (err) {
        console.error('Delete Flow Error:', err);
        res.status(500).json({ error: 'Failed to delete flow' });
    }
});

module.exports = router;
