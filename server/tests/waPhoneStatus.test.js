jest.mock('axios');
const axios = require('axios');
const { fetchPhoneDetails, findPhoneNumberId, applyPhoneDetails, phoneDetailsPatch } = require('../utils/waPhoneStatus');

beforeEach(() => axios.get.mockReset());

test('reads the current limit field and display name status from the phone number', async () => {
    axios.get.mockResolvedValue({ data: { id: 'p1', name_status: 'AVAILABLE_WITHOUT_REVIEW', messaging_limit_tier: 'TIER_250', whatsapp_business_manager_messaging_limit: 'TIER_2K' } });
    const user = {};
    applyPhoneDetails(user, await fetchPhoneDetails('p1', 't'));
    expect(axios.get.mock.calls[0][0]).toMatch(/\/p1$/);
    expect(axios.get.mock.calls[0][1].params.fields).toContain('whatsapp_business_manager_messaging_limit');
    expect(user).toMatchObject({ metaTier: 'TIER_2K', metaNameStatus: 'AVAILABLE_WITHOUT_REVIEW' });
});

test('retries without the new limit field when Meta rejects it', async () => {
    axios.get.mockRejectedValueOnce({ response: { data: { error: { code: 100, message: 'Invalid parameter' } } } })
        .mockResolvedValueOnce({ data: { id: 'p1', messaging_limit_tier: 'TIER_1K' } });
    const user = {};
    applyPhoneDetails(user, await fetchPhoneDetails('p1', 't'));
    expect(user.metaTier).toBe('TIER_1K');
});

test('other Meta errors are not swallowed', async () => {
    axios.get.mockRejectedValue({ response: { data: { error: { code: 190 } } } });
    await expect(fetchPhoneDetails('p1', 't')).rejects.toBeTruthy();
    expect(axios.get).toHaveBeenCalledTimes(1);
});

test('keeps the connected number when the account has several', async () => {
    axios.get.mockResolvedValue({ data: { data: [{ id: 'a' }, { id: 'b' }] } });
    expect(await findPhoneNumberId('w', 't', 'b')).toBe('b');
    expect(await findPhoneNumberId('w', 't', 'gone')).toBe('a');
});

test('missing values are kept for the same number only', () => {
    const user = { metaPhoneNumberId: 'p1', metaTier: 'TIER_2K', metaNameStatus: 'APPROVED' };
    applyPhoneDetails(user, { id: 'p1' });
    expect(user).toMatchObject({ metaTier: 'TIER_2K', metaNameStatus: 'APPROVED' });
    applyPhoneDetails(user, { id: 'p2' });
    expect(user).toMatchObject({ metaTier: 'UNKNOWN', metaNameStatus: null });
});

test('phoneDetailsPatch gives the fields to save without touching the current status', () => {
    const current = { metaPhoneNumberId: 'p1', metaTier: 'TIER_2K', metaNameStatus: 'APPROVED' };
    expect(phoneDetailsPatch(current, { id: 'p1', quality_rating: 'GREEN' })).toMatchObject({ metaPhoneNumberId: 'p1', metaQualityRating: 'GREEN', metaTier: 'TIER_2K', metaNameStatus: 'APPROVED' });
    expect(phoneDetailsPatch(current, { id: 'p2' })).toMatchObject({ metaTier: 'UNKNOWN', metaNameStatus: null });
    expect(phoneDetailsPatch(null, { id: 'p3', messaging_limit_tier: 'TIER_1K' })).toMatchObject({ metaTier: 'TIER_1K' });
    expect(current.metaTier).toBe('TIER_2K');
});
