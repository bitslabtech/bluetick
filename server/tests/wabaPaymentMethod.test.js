// primary_funding_id on the WhatsApp account tells whether a payment method is attached on Meta.
jest.mock('axios');
const axios = require('axios');
const { getWabaPaymentMethod } = require('../utils/wabaPaymentMethod');

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
});

test('a funding id means a payment method is set', async () => {
    axios.get.mockResolvedValue({ data: { id: '1', status: 'ACTIVE', currency: 'USD', primary_funding_id: '1972385232742146' } });
    const r = await getWabaPaymentMethod('waba-a', 't');
    expect(r).toEqual({ hasPaymentMethod: true, currency: 'USD', accountStatus: 'ACTIVE' });
    expect(axios.get.mock.calls[0][1].params.fields).toBe('primary_funding_id,currency,status');
});

test('a missing or null funding id means no payment method', async () => {
    axios.get.mockResolvedValueOnce({ data: { id: '2', status: 'ACTIVE', currency: 'INR' } });
    expect((await getWabaPaymentMethod('waba-b', 't')).hasPaymentMethod).toBe(false);
    axios.get.mockResolvedValueOnce({ data: { id: '3', primary_funding_id: null } });
    expect((await getWabaPaymentMethod('waba-c', 't')).hasPaymentMethod).toBe(false);
});

test('an error from Meta gives unknown and is not cached', async () => {
    axios.get.mockRejectedValueOnce(new Error('timeout'));
    expect((await getWabaPaymentMethod('waba-d', 't')).hasPaymentMethod).toBeNull();
    axios.get.mockResolvedValueOnce({ data: { primary_funding_id: '9' } });
    expect((await getWabaPaymentMethod('waba-d', 't')).hasPaymentMethod).toBe(true);
});

test('answers are cached unless forced', async () => {
    axios.get.mockResolvedValue({ data: { primary_funding_id: '9' } });
    await getWabaPaymentMethod('waba-e', 't');
    await getWabaPaymentMethod('waba-e', 't');
    expect(axios.get).toHaveBeenCalledTimes(1);
    await getWabaPaymentMethod('waba-e', 't', { force: true });
    expect(axios.get).toHaveBeenCalledTimes(2);
});
