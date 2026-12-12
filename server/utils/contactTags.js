const { QueryTypes } = require('sequelize');

/**
 * Tag counting done by the database, so these screens never load every contact into memory (#48).
 * `tags` is a Postgres text array; unnest() turns each tag into a row we can group.
 */

// Every distinct tag with how many contacts carry it, split by opted-out / sendable.
// "Sendable" matches the campaign rule: status is neither Opted Out nor Not on WhatsApp.
async function countTags(Contact, userId) {
    const table = Contact.getTableName();
    return Contact.sequelize.query(
        `SELECT t.tag AS tag,
                COUNT(*)::int AS total,
                (COUNT(*) FILTER (WHERE c."status" NOT IN ('Opted Out', 'Not on WhatsApp')))::int AS sendable,
                (COUNT(*) FILTER (WHERE c."status" = 'Opted Out'))::int AS "optedOut"
           FROM "${table}" c
          CROSS JOIN LATERAL unnest(c."tags") AS t(tag)
          WHERE c."userId" = :userId AND t.tag IS NOT NULL
          GROUP BY t.tag`,
        { replacements: { userId }, type: QueryTypes.SELECT }
    );
}

module.exports = { countTags };
