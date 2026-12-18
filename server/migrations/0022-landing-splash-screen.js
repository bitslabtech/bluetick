// Splash screen settings (Superadmin → Landing Page → Splash Screen).
//
// One JSON column on the single LandingPages row. NULL means "not set yet": utils/splashScreen.js fills in the
// defaults (splash off), so no row needs to be written here.
// Undo: `down` drops the column (the splash just stops showing).
module.exports = {
    async up({ context: { sequelize } }) {
        await sequelize.query(`ALTER TABLE "LandingPages" ADD COLUMN IF NOT EXISTS "splashScreen" JSON`);
    },
    async down({ context: { sequelize } }) {
        await sequelize.query(`ALTER TABLE "LandingPages" DROP COLUMN IF EXISTS "splashScreen"`);
    },
};
