/**
 * Flow runner (plan bugs 5.9, 5.10), models stubbed:
 *   5.9  a resumed run carries on the run's open log, so it ends as "completed" with the full step count
 *   5.10 the handoff note goes into the conversation's notes, not into Messages (the campaigns table)
 */
const mockLogFindOne = jest.fn();
const mockLogUpdate = jest.fn();
const mockLogCreate = jest.fn();
const mockConvFindOne = jest.fn();
jest.mock('../models/FlowExecutionLog', () => ({
    findOne: (...a) => mockLogFindOne(...a), update: (...a) => mockLogUpdate(...a), create: (...a) => mockLogCreate(...a),
}));
jest.mock('../models/ContactFlowState', () => ({ destroy: jest.fn(), findOrCreate: jest.fn(async () => [{}, true]) }));
jest.mock('../models/ChatMessage', () => ({}));
jest.mock('../models/Contact', () => ({}));
jest.mock('../models/Conversation', () => ({ findOne: (...a) => mockConvFindOne(...a) }));
jest.mock('../models/Message', () => { throw new Error('the flow runner must not touch the campaigns table'); });
jest.mock('../socket', () => ({ getIo: () => ({ to: () => ({ emit: () => {} }) }) }));
jest.mock('../services/outbound', () => ({}));

const FlowRunner = require('../services/FlowRunner');

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const flow = { id: 'f1', nodes: [{ id: 'n1', type: 'triggerNode' }, { id: 'n2', type: 'messageNode', data: {} }], edges: [] };

test('5.9 a resumed run picks up the open log and its step count, then finishes it as completed', async () => {
    mockLogFindOne.mockResolvedValue({ id: 'log-7', nodesExecuted: 3 });
    const runner = new FlowRunner({}, null, 'u1');
    await runner.executeFlow(flow, 'c1', 'n2'); // n2 has no outgoing edge: the flow ends here
    expect(mockLogFindOne).toHaveBeenCalledWith(expect.objectContaining({ where: { flowId: 'f1', contactId: 'c1', status: 'triggered' } }));
    expect(mockLogCreate).not.toHaveBeenCalled();
    expect(mockLogUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'completed', nodesExecuted: 4 }),
        { where: { id: 'log-7' } });
});

test('5.9 a resume with no open log (e.g. it was already finished) changes no log', async () => {
    mockLogFindOne.mockResolvedValue(null);
    await new FlowRunner({}, null, 'u1').executeFlow(flow, 'c1', 'n2');
    expect(mockLogUpdate).not.toHaveBeenCalled();
    expect(mockLogCreate).not.toHaveBeenCalled();
});

test('5.9 a fresh trigger still creates its log', async () => {
    mockLogCreate.mockResolvedValue({ id: 'log-new' });
    await new FlowRunner({}, null, 'u1').executeFlow({ ...flow, nodes: [flow.nodes[0]] }, 'c1');
    expect(mockLogFindOne).not.toHaveBeenCalled();
    expect(mockLogUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'completed', nodesExecuted: 1 }), { where: { id: 'log-new' } });
});

test('5.10 the handoff note is added to the conversation notes and the conversation is opened', async () => {
    const conv = { id: 'conv-1', notes: 'VIP customer', save: jest.fn() };
    mockConvFindOne.mockResolvedValue(conv);
    const runner = new FlowRunner({}, { phoneNumber: '919800000000' }, 'u1');
    const handoff = { id: 'h1', type: 'handoffNode', data: { assignedTo: 'agent-2', message: ' Wants a refund ' } };
    await runner.traverseNode(handoff, { id: 'f1', nodes: [handoff], edges: [] }, 'c1');
    expect(conv.notes).toBe('VIP customer\n\nBot handoff: Wants a refund');
    expect(conv.status).toBe('open');
    expect(conv.assignedTo).toBe('agent-2');
    expect(conv.save).toHaveBeenCalledTimes(1);
});
