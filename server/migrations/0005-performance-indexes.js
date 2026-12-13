// Phase 2 indexes (DB_OPTIMIZATION_PLAN.md section 6): the lookups every inbound message, send, list page
// and background job makes, which until now read whole tables.
//
// Built with CREATE INDEX CONCURRENTLY, so the app keeps reading and writing while each builds. That can't
// run in a transaction, so each index is its own step. Every step is safe to repeat: an index already
// there is left alone, and one left half-built by a failed run is dropped and built again.
//
// Not declared in the models: on a database built by migrations (DB_SCHEMA_MODE=migrations), this file is
// the source of truth for indexes, and migrations/expected-schema.txt lists the result.
//
// Undo: `down` drops them all. Dropping an index never changes data.
const INDEXES = [
    // ── Every inbound message and send ──
    { name: 'settings_meta_phone_number_id', table: 'Settings', on: '("metaPhoneNumberId")' },
    { name: 'settings_meta_business_account_id', table: 'Settings', on: '("metaBusinessAccountId")' },
    { name: 'conversations_user_id_last_message_at', table: 'Conversations', on: '("userId", "lastMessageAt" DESC)' },
    { name: 'chat_messages_conversation_id_timestamp', table: 'ChatMessages', on: '("conversationId", "timestamp")' },
    { name: 'contact_flow_states_contact_id', table: 'ContactFlowStates', on: '("contactId")' },
    { name: 'contact_flow_states_flow_id', table: 'ContactFlowStates', on: '("flowId")' },
    // Keyword triggers are matched as LOWER("triggerKeyword") = :text for one account; also serves "flows of a user"
    { name: 'flows_user_id_lower_trigger_keyword', table: 'Flows', on: '("userId", lower("triggerKeyword"))' },
    { name: 'templates_user_id_name_language', table: 'Templates', on: '("userId", name, language)' },
    { name: 'templates_user_id_meta_template_id', table: 'Templates', on: '("userId", "metaTemplateId")' },
    // A resumed flow run looks up its open log (plan bug 5.9)
    {
        name: 'flow_execution_logs_open_run', table: 'FlowExecutionLogs',
        on: '("flowId", "contactId", "createdAt" DESC)', where: `status = 'triggered'`,
    },

    // ── Online store ──
    { name: 'wa_products_store_id_created_at', table: 'WaProducts', on: '("storeId", "createdAt" DESC)' },
    { name: 'wa_products_store_id_slug', table: 'WaProducts', on: '("storeId", slug)' },
    { name: 'wa_orders_store_id_status_created_at', table: 'WaOrders', on: '("storeId", status, "createdAt")' },
    { name: 'wa_orders_store_customer_id', table: 'WaOrders', on: '("storeCustomerId")' },
    // Abandoned-cart job: pending orders with no reminder yet, by age (utils/abandonedCartQuery.js)
    {
        name: 'wa_orders_cart_reminder_due', table: 'WaOrders',
        on: '("createdAt")', where: `status = 'pending' AND "abandonedReminderSent" = false`,
    },
    { name: 'wa_stores_user_id', table: 'WaStores', on: '("userId")' },

    // ── Accounts, team, plans ──
    { name: 'users_parent_user_id', table: 'Users', on: '("parentUserId")' },
    { name: 'users_referred_by', table: 'Users', on: '("referredBy")' },
    { name: 'users_plan_status_plan_expiry', table: 'Users', on: '("planStatus", "planExpiry")' },
    { name: 'user_addons_status_current_period_end', table: 'UserAddons', on: '(status, "currentPeriodEnd")' },
    { name: 'transactions_user_id_status', table: 'Transactions', on: '("userId", status)' },
    { name: 'transactions_transaction_reference', table: 'Transactions', on: '("transactionReference")' },
    { name: 'referral_rewards_referrer_id', table: 'ReferralRewards', on: '("referrerId")' },
    { name: 'tech_partner_earnings_referrer_id', table: 'TechPartnerEarnings', on: '("referrerId")' },

    // ── Lists by account ──
    { name: 'vcards_user_id', table: 'Vcards', on: '("userId")' },
    { name: 'vcard_enquiries_user_id_type', table: 'VcardEnquiries', on: '("userId", type)' },
    { name: 'meta_ad_campaigns_user_id', table: 'MetaAdCampaigns', on: '("userId")' },
    { name: 'nfc_cards_user_id', table: 'NfcCards', on: '("userId")' },
    { name: 'nfc_orders_user_id', table: 'NfcOrders', on: '("userId")' },
    { name: 'forms_user_id', table: 'Forms', on: '("userId")' },
    { name: 'form_responses_form_id', table: 'FormResponses', on: '("formId")' },
    { name: 'webhooks_user_id', table: 'Webhooks', on: '("userId")' },
    { name: 'tickets_user_id', table: 'Tickets', on: '("userId")' },
    { name: 'labels_user_id', table: 'Labels', on: '("userId")' },
    // Click-to-WhatsApp ad reports group and filter contacts by the ad they came from
    {
        name: 'contacts_user_id_ctwa_source_id', table: 'Contacts',
        on: `("userId", ("ctwaSource"->>'source_id'))`, where: '"ctwaSource" IS NOT NULL',
    },

    // ── Campaigns ──
    { name: 'messages_user_id_created_at', table: 'Messages', on: '("userId", "createdAt")' },
    { name: 'messages_status_scheduled_for', table: 'Messages', on: '(status, "scheduledFor")' },
    { name: 'messages_created_by_id', table: 'Messages', on: '("createdById")' },

    // ── Logs and background jobs (retention clean-ups, history pages) ──
    { name: 'ai_token_logs_user_id_created_at', table: 'AiTokenLogs', on: '("userId", "createdAt")' },
    { name: 'activity_logs_created_at', table: 'ActivityLogs', on: '("createdAt")' },
    { name: 'flow_execution_logs_user_id_created_at', table: 'FlowExecutionLogs', on: '("userId", "createdAt")' },
    { name: 'webhook_events_processed_at', table: 'WebhookEvents', on: '("processedAt")' },
    { name: 'system_notifications_status_created_at', table: 'SystemNotifications', on: '(status, "createdAt")' },
];

/**
 * CREATE INDEX CONCURRENTLY, safe to repeat. `on` is the column list in brackets; `using` the index type.
 * Returns 'exists' or 'created'.
 */
async function createIndexConcurrently(sequelize, { name, table, on, where, using }) {
    const [found] = await sequelize.query(
        `SELECT i.indisvalid AS valid FROM pg_class c JOIN pg_index i ON i.indexrelid = c.oid
         WHERE c.relname = :name AND c.relnamespace = 'public'::regnamespace`,
        { replacements: { name }, type: sequelize.QueryTypes.SELECT });
    if (found && found.valid) return 'exists';
    // A build that failed part-way leaves an invalid index; IF NOT EXISTS would then skip it for ever.
    if (found) await sequelize.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
    await sequelize.query(
        `CREATE INDEX CONCURRENTLY IF NOT EXISTS "${name}" ON "${table}"${using ? ` USING ${using}` : ''} ${on}${where ? ` WHERE ${where}` : ''}`);
    return 'created';
}

module.exports = {
    INDEXES,
    createIndexConcurrently,
    async up({ context: { sequelize } }) {
        for (const index of INDEXES) await createIndexConcurrently(sequelize, index);
    },
    async down({ context: { sequelize } }) {
        for (const { name } of INDEXES) await sequelize.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
    },
};
