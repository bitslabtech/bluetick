// findOrCreateRow: find, else create, and when a simultaneous request wins the unique index, return its row.
const { findOrCreateRow, isUniqueViolation } = require('../utils/findOrCreateRow');

const uniqueError = () => Object.assign(new Error('Validation error'), { name: 'SequelizeUniqueConstraintError' });

function stubModel({ findResults = [], createImpl } = {}) {
    const finds = [...findResults];
    const Model = {
        findOne: jest.fn(async () => (finds.length ? finds.shift() : null)),
        create: jest.fn(createImpl || (async (values) => ({ ...values, id: 'new' }))),
        sequelize: { transaction: jest.fn(async (_opts, fn) => fn({ savepoint: true })) },
    };
    return Model;
}

const where = { userId: 'u1', phoneNumber: '919800000001' };
const defaults = { ...where, contactName: 'A' };

test('returns the existing row without creating', async () => {
    const Model = stubModel({ findResults: [{ id: 'old' }] });
    expect(await findOrCreateRow(Model, { where, defaults })).toEqual([{ id: 'old' }, false]);
    expect(Model.create).not.toHaveBeenCalled();
    expect(Model.findOne).toHaveBeenCalledWith({ where });
});

test('creates the row when none exists', async () => {
    const Model = stubModel();
    const [row, created] = await findOrCreateRow(Model, { where, defaults });
    expect(created).toBe(true);
    expect(row.id).toBe('new');
    expect(Model.create).toHaveBeenCalledWith(defaults);
    expect(Model.sequelize.transaction).not.toHaveBeenCalled();
});

test('returns the row a simultaneous request created when the create hits the unique index', async () => {
    const Model = stubModel({ findResults: [null, { id: 'theirs' }], createImpl: async () => { throw uniqueError(); } });
    expect(await findOrCreateRow(Model, { where, defaults })).toEqual([{ id: 'theirs' }, false]);
    expect(Model.findOne).toHaveBeenCalledTimes(2);
});

test('rethrows a unique error that is not about this row', async () => {
    const Model = stubModel({ createImpl: async () => { throw uniqueError(); } });
    await expect(findOrCreateRow(Model, { where, defaults })).rejects.toThrow('Validation error');
});

test('rethrows any other error', async () => {
    const Model = stubModel({ createImpl: async () => { throw new Error('db down'); } });
    await expect(findOrCreateRow(Model, { where, defaults })).rejects.toThrow('db down');
    expect(Model.findOne).toHaveBeenCalledTimes(1);
});

test("inside a caller's transaction, creates in a savepoint and reads within the transaction", async () => {
    const Model = stubModel();
    const transaction = { id: 'outer' };
    await findOrCreateRow(Model, { where, defaults, transaction });
    expect(Model.findOne).toHaveBeenCalledWith({ where, transaction });
    expect(Model.sequelize.transaction).toHaveBeenCalledWith({ transaction }, expect.any(Function));
    expect(Model.create).toHaveBeenCalledWith(defaults, { transaction: { savepoint: true } });
});

test('isUniqueViolation recognises the Sequelize error and the raw Postgres code', () => {
    expect(isUniqueViolation(uniqueError())).toBe(true);
    expect(isUniqueViolation({ original: { code: '23505' } })).toBe(true);
    expect(isUniqueViolation(new Error('x'))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
});
