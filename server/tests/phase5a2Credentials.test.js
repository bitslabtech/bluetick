/**
 * Database plan, Phase 5a.2: sending credentials and the webhook's number lookup read
 * WhatsappAccounts (the only place the account is kept since the old columns were dropped).
 * (Checked on a real Postgres too.)
 */
const mockAccountFind = jest.fn();
const mockAccountFindAll = jest.fn();
const mockSettingsFind = jest.fn();
const mockUserFind = jest.fn();
jest.mock('../config/database', () => ({ sequelize: {} }));
jest.mock('../models/WhatsappAccount', () => ({ findOne: (...a) => mockAccountFind(...a), findAll: (...a) => mockAccountFindAll(...a), create: jest.fn() }));
jest.mock('../models/Settings', () => ({ findOne: (...a) => mockSettingsFind(...a) }));
jest.mock('../models/User', () => ({ findByPk: (...a) => mockUserFind(...a) }));

const { resolveCredentials } = require('../services/outbound/credentials');
const wa = require('../services/whatsappAccounts');

beforeEach(() => {
    [mockAccountFind, mockAccountFindAll, mockSettingsFind, mockUserFind].forEach((m) => m.mockReset());
    wa.clearOwnerCache();
});

test('credentials come from the WhatsappAccounts row', async () => {
    mockAccountFind.mockResolvedValue({ accessToken: 'TOK ', phoneNumberId: '111', wabaId: 'W1', source: 'settings' });
    expect(await resolveCredentials('o1')).toEqual({ token: 'TOK', phoneNumberId: '111', wabaId: 'W1', from: 'settings' });
    expect(mockSettingsFind).not.toHaveBeenCalled();
});

test('a row without a number (a sign-up that stopped half way) is not connected, and is not read from the old columns', async () => {
    mockAccountFind.mockResolvedValue({ accessToken: 'TOK', phoneNumberId: null, wabaId: 'W1', source: 'user' });
    expect(await resolveCredentials('o1')).toBeNull();
    expect(mockSettingsFind).not.toHaveBeenCalled();
});

test('no row: not connected (the old columns are gone)', async () => {
    mockAccountFind.mockResolvedValue(null);
    expect(await resolveCredentials('o2')).toBeNull();
    expect(mockSettingsFind).not.toHaveBeenCalled();
    expect(mockUserFind).not.toHaveBeenCalled();
});

test('number lookup: by number, else by a WABA with one number, cached', async () => {
    mockAccountFind.mockResolvedValueOnce({ ownerId: 'o1' });
    expect(await wa.ownerOfNumber('111')).toBe('o1');
    expect(await wa.ownerOfNumber('111')).toBe('o1');
    expect(mockAccountFind).toHaveBeenCalledTimes(1);

    mockAccountFind.mockResolvedValue(null);
    mockAccountFindAll.mockResolvedValueOnce([{ ownerId: 'o3' }]);
    expect(await wa.ownerOfNumber('999', 'W3')).toBe('o3');
    mockAccountFindAll.mockResolvedValueOnce([{ ownerId: 'o4' }, { ownerId: 'o5' }]);
    expect(await wa.ownerOfNumber(null, 'W-shared')).toBeNull(); // two numbers on the WABA: not guessed
});
