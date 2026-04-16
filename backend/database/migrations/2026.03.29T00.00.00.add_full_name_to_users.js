'use strict'

/** @type {import('@strapi/strapi').Migration} */
module.exports = {
  async up(knex) {
    const hasTable = await knex.schema.hasTable('up_users')
    if (!hasTable) return
    const hasColumn = await knex.schema.hasColumn('up_users', 'full_name')
    if (!hasColumn) {
      await knex.schema.alterTable('up_users', (table) => {
        table.string('full_name').nullable()
      })
    }
  },

  async down(knex) {
    const hasColumn = await knex.schema.hasColumn('up_users', 'full_name')
    if (hasColumn) {
      await knex.schema.alterTable('up_users', (table) => {
        table.dropColumn('full_name')
      })
    }
  },
}
