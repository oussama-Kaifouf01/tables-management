'use strict'

/** @type {import('@strapi/strapi').Migration} */
module.exports = {
  async up(knex) {
    if (await knex.schema.hasTable('receiver_states')) {
      await knex.raw('CREATE UNIQUE INDEX IF NOT EXISTS receiver_states_restaurant_key_unique ON receiver_states (restaurant_key)')
    }
    if (await knex.schema.hasTable('receiver_tickets')) {
      await knex.raw('CREATE UNIQUE INDEX IF NOT EXISTS receiver_tickets_order_key_unique ON receiver_tickets (order_key)')
    }
  },

  async down(knex) {
    if (await knex.schema.hasTable('receiver_states')) {
      await knex.raw('DROP INDEX IF EXISTS receiver_states_restaurant_key_unique')
    }
    if (await knex.schema.hasTable('receiver_tickets')) {
      await knex.raw('DROP INDEX IF EXISTS receiver_tickets_order_key_unique')
    }
  },
}
