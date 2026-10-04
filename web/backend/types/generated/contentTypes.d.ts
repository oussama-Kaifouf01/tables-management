import type { Schema, Struct } from '@strapi/strapi';

export interface AdminApiToken extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_api_tokens';
  info: {
    description: '';
    displayName: 'Api Token';
    name: 'Api Token';
    pluralName: 'api-tokens';
    singularName: 'api-token';
  };
  options: {
    draftAndPublish: false;
  };
  pluginOptions: {
    'content-manager': {
      visible: false;
    };
    'content-type-builder': {
      visible: false;
    };
  };
  attributes: {
    accessKey: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    description: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }> &
      Schema.Attribute.DefaultTo<''>;
    encryptedKey: Schema.Attribute.Text &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }>;
    expiresAt: Schema.Attribute.DateTime;
    lastUsedAt: Schema.Attribute.DateTime;
    lifespan: Schema.Attribute.BigInteger;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<'oneToMany', 'admin::api-token'> &
      Schema.Attribute.Private;
    name: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }>;
    permissions: Schema.Attribute.Relation<
      'oneToMany',
      'admin::api-token-permission'
    >;
    publishedAt: Schema.Attribute.DateTime;
    type: Schema.Attribute.Enumeration<['read-only', 'full-access', 'custom']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'read-only'>;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface AdminApiTokenPermission extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_api_token_permissions';
  info: {
    description: '';
    displayName: 'API Token Permission';
    name: 'API Token Permission';
    pluralName: 'api-token-permissions';
    singularName: 'api-token-permission';
  };
  options: {
    draftAndPublish: false;
  };
  pluginOptions: {
    'content-manager': {
      visible: false;
    };
    'content-type-builder': {
      visible: false;
    };
  };
  attributes: {
    action: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'admin::api-token-permission'
    > &
      Schema.Attribute.Private;
    publishedAt: Schema.Attribute.DateTime;
    token: Schema.Attribute.Relation<'manyToOne', 'admin::api-token'>;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface AdminPermission extends Struct.CollectionTypeSchema {
  collectionName: 'admin_permissions';
  info: {
    description: '';
    displayName: 'Permission';
    name: 'Permission';
    pluralName: 'permissions';
    singularName: 'permission';
  };
  options: {
    draftAndPublish: false;
  };
  pluginOptions: {
    'content-manager': {
      visible: false;
    };
    'content-type-builder': {
      visible: false;
    };
  };
  attributes: {
    action: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }>;
    actionParameters: Schema.Attribute.JSON & Schema.Attribute.DefaultTo<{}>;
    conditions: Schema.Attribute.JSON & Schema.Attribute.DefaultTo<[]>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<'oneToMany', 'admin::permission'> &
      Schema.Attribute.Private;
    properties: Schema.Attribute.JSON & Schema.Attribute.DefaultTo<{}>;
    publishedAt: Schema.Attribute.DateTime;
    role: Schema.Attribute.Relation<'manyToOne', 'admin::role'>;
    subject: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }>;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface AdminRole extends Struct.CollectionTypeSchema {
  collectionName: 'admin_roles';
  info: {
    description: '';
    displayName: 'Role';
    name: 'Role';
    pluralName: 'roles';
    singularName: 'role';
  };
  options: {
    draftAndPublish: false;
  };
  pluginOptions: {
    'content-manager': {
      visible: false;
    };
    'content-type-builder': {
      visible: false;
    };
  };
  attributes: {
    code: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    description: Schema.Attribute.String;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<'oneToMany', 'admin::role'> &
      Schema.Attribute.Private;
    name: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }>;
    permissions: Schema.Attribute.Relation<'oneToMany', 'admin::permission'>;
    publishedAt: Schema.Attribute.DateTime;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    users: Schema.Attribute.Relation<'manyToMany', 'admin::user'>;
  };
}

export interface AdminSession extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_sessions';
  info: {
    description: 'Session Manager storage';
    displayName: 'Session';
    name: 'Session';
    pluralName: 'sessions';
    singularName: 'session';
  };
  options: {
    draftAndPublish: false;
  };
  pluginOptions: {
    'content-manager': {
      visible: false;
    };
    'content-type-builder': {
      visible: false;
    };
    i18n: {
      localized: false;
    };
  };
  attributes: {
    absoluteExpiresAt: Schema.Attribute.DateTime & Schema.Attribute.Private;
    childId: Schema.Attribute.String & Schema.Attribute.Private;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    deviceId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Private;
    expiresAt: Schema.Attribute.DateTime &
      Schema.Attribute.Required &
      Schema.Attribute.Private;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<'oneToMany', 'admin::session'> &
      Schema.Attribute.Private;
    origin: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Private;
    publishedAt: Schema.Attribute.DateTime;
    sessionId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Private &
      Schema.Attribute.Unique;
    status: Schema.Attribute.String & Schema.Attribute.Private;
    type: Schema.Attribute.String & Schema.Attribute.Private;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    userId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Private;
  };
}

export interface AdminTransferToken extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_transfer_tokens';
  info: {
    description: '';
    displayName: 'Transfer Token';
    name: 'Transfer Token';
    pluralName: 'transfer-tokens';
    singularName: 'transfer-token';
  };
  options: {
    draftAndPublish: false;
  };
  pluginOptions: {
    'content-manager': {
      visible: false;
    };
    'content-type-builder': {
      visible: false;
    };
  };
  attributes: {
    accessKey: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    description: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }> &
      Schema.Attribute.DefaultTo<''>;
    expiresAt: Schema.Attribute.DateTime;
    lastUsedAt: Schema.Attribute.DateTime;
    lifespan: Schema.Attribute.BigInteger;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'admin::transfer-token'
    > &
      Schema.Attribute.Private;
    name: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }>;
    permissions: Schema.Attribute.Relation<
      'oneToMany',
      'admin::transfer-token-permission'
    >;
    publishedAt: Schema.Attribute.DateTime;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface AdminTransferTokenPermission
  extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_transfer_token_permissions';
  info: {
    description: '';
    displayName: 'Transfer Token Permission';
    name: 'Transfer Token Permission';
    pluralName: 'transfer-token-permissions';
    singularName: 'transfer-token-permission';
  };
  options: {
    draftAndPublish: false;
  };
  pluginOptions: {
    'content-manager': {
      visible: false;
    };
    'content-type-builder': {
      visible: false;
    };
  };
  attributes: {
    action: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'admin::transfer-token-permission'
    > &
      Schema.Attribute.Private;
    publishedAt: Schema.Attribute.DateTime;
    token: Schema.Attribute.Relation<'manyToOne', 'admin::transfer-token'>;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface AdminUser extends Struct.CollectionTypeSchema {
  collectionName: 'admin_users';
  info: {
    description: '';
    displayName: 'User';
    name: 'User';
    pluralName: 'users';
    singularName: 'user';
  };
  options: {
    draftAndPublish: false;
  };
  pluginOptions: {
    'content-manager': {
      visible: false;
    };
    'content-type-builder': {
      visible: false;
    };
  };
  attributes: {
    blocked: Schema.Attribute.Boolean &
      Schema.Attribute.Private &
      Schema.Attribute.DefaultTo<false>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    email: Schema.Attribute.Email &
      Schema.Attribute.Required &
      Schema.Attribute.Private &
      Schema.Attribute.Unique &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 6;
      }>;
    firstname: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }>;
    isActive: Schema.Attribute.Boolean &
      Schema.Attribute.Private &
      Schema.Attribute.DefaultTo<false>;
    lastname: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }>;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<'oneToMany', 'admin::user'> &
      Schema.Attribute.Private;
    password: Schema.Attribute.Password &
      Schema.Attribute.Private &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 6;
      }>;
    preferedLanguage: Schema.Attribute.String;
    publishedAt: Schema.Attribute.DateTime;
    registrationToken: Schema.Attribute.String & Schema.Attribute.Private;
    resetPasswordToken: Schema.Attribute.String & Schema.Attribute.Private;
    roles: Schema.Attribute.Relation<'manyToMany', 'admin::role'> &
      Schema.Attribute.Private;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    username: Schema.Attribute.String;
  };
}

export interface ApiApiKeyApiKey extends Struct.CollectionTypeSchema {
  collectionName: 'api_keys';
  info: {
    description: 'API keys for external API authentication';
    displayName: 'Api Key';
    pluralName: 'api-keys';
    singularName: 'api-key';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    active: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>;
    bookosId: Schema.Attribute.String & Schema.Attribute.Unique;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    deletedAt: Schema.Attribute.DateTime;
    displaySuffix: Schema.Attribute.String;
    keyHash: Schema.Attribute.String;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::api-key.api-key'
    > &
      Schema.Attribute.Private;
    publishedAt: Schema.Attribute.DateTime;
    restaurant: Schema.Attribute.Relation<
      'manyToOne',
      'api::restaurant.restaurant'
    >;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiAreaArea extends Struct.CollectionTypeSchema {
  collectionName: 'areas';
  info: {
    description: 'Named floor section (e.g. Inside, Terrace)';
    displayName: 'Area';
    pluralName: 'areas';
    singularName: 'area';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    bookable: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>;
    bookableOnline: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>;
    bookingPriority: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<5>;
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    internalNote: Schema.Attribute.String;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::area.area'> &
      Schema.Attribute.Private;
    metadata: Schema.Attribute.JSON;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    openingHours: Schema.Attribute.Relation<
      'manyToMany',
      'api::opening-hour.opening-hour'
    >;
    publishedAt: Schema.Attribute.DateTime;
    restaurant: Schema.Attribute.Relation<
      'manyToOne',
      'api::restaurant.restaurant'
    >;
    tableCombinations: Schema.Attribute.Relation<
      'oneToMany',
      'api::table-combination.table-combination'
    >;
    tables: Schema.Attribute.Relation<'oneToMany', 'api::table.table'>;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiBookingCustomFieldBookingCustomField
  extends Struct.CollectionTypeSchema {
  collectionName: 'booking_custom_fields';
  info: {
    description: 'Guest-submitted value for a custom field on a booking';
    displayName: 'Booking Custom Field';
    pluralName: 'booking-custom-fields';
    singularName: 'booking-custom-field';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    booking: Schema.Attribute.Relation<'manyToOne', 'api::booking.booking'>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    customField: Schema.Attribute.Relation<
      'manyToOne',
      'api::custom-field.custom-field'
    >;
    label: Schema.Attribute.String;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::booking-custom-field.booking-custom-field'
    > &
      Schema.Attribute.Private;
    multipleChoiceValueName: Schema.Attribute.String;
    name: Schema.Attribute.String;
    publishedAt: Schema.Attribute.DateTime;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    value: Schema.Attribute.JSON;
  };
}

export interface ApiBookingPageConfigBookingPageConfig
  extends Struct.CollectionTypeSchema {
  collectionName: 'booking_page_configs';
  info: {
    description: 'Public booking page configuration per restaurant';
    displayName: 'Booking Page Config';
    pluralName: 'booking-page-configs';
    singularName: 'booking-page-config';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    allowCollectionOrders: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<false>;
    allowPreOrder: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    allowReservations: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<true>;
    allowScheduledCollectionOrders: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<true>;
    bookosId: Schema.Attribute.String & Schema.Attribute.Unique;
    coverImage: Schema.Attribute.Media<'images'>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    customQuestions: Schema.Attribute.JSON;
    enabled: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::booking-page-config.booking-page-config'
    > &
      Schema.Attribute.Private;
    logo: Schema.Attribute.Media<'images'>;
    publishedAt: Schema.Attribute.DateTime;
    requireEmail: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    requireTerms: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>;
    restaurant: Schema.Attribute.Relation<
      'oneToOne',
      'api::restaurant.restaurant'
    >;
    scheduledOrderLeadMinutes: Schema.Attribute.Integer &
      Schema.Attribute.SetMinMax<
        {
          max: 180;
          min: 0;
        },
        number
      > &
      Schema.Attribute.DefaultTo<30>;
    showEmail: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>;
    termsAndConditions: Schema.Attribute.Text;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiBookingPreOrderItemBookingPreOrderItem
  extends Struct.CollectionTypeSchema {
  collectionName: 'booking_pre_order_items';
  info: {
    description: 'A menu item pre-ordered by a guest for a booking or customer order';
    displayName: 'Pre-Order Item';
    pluralName: 'booking-pre-order-items';
    singularName: 'booking-pre-order-item';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    booking: Schema.Attribute.Relation<'manyToOne', 'api::booking.booking'>;
    course: Schema.Attribute.Enumeration<
      ['starter', 'main', 'dessert', 'drink', 'side']
    > &
      Schema.Attribute.DefaultTo<'main'>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    customerOrder: Schema.Attribute.Relation<
      'manyToOne',
      'api::customer-order.customer-order'
    >;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::booking-pre-order-item.booking-pre-order-item'
    > &
      Schema.Attribute.Private;
    menuItem: Schema.Attribute.Relation<
      'manyToOne',
      'api::menu-item.menu-item'
    >;
    notes: Schema.Attribute.Text;
    publishedAt: Schema.Attribute.DateTime;
    quantity: Schema.Attribute.Integer &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMax<
        {
          min: 1;
        },
        number
      > &
      Schema.Attribute.DefaultTo<1>;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    variant: Schema.Attribute.Relation<
      'manyToOne',
      'api::menu-item-variant.menu-item-variant'
    >;
  };
}

export interface ApiBookingTableBookingTable
  extends Struct.CollectionTypeSchema {
  collectionName: 'booking_tables';
  info: {
    description: 'Junction with snapshot data for table at booking time';
    displayName: 'Booking Table';
    pluralName: 'booking-tables';
    singularName: 'booking-table';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    areaSnapshot: Schema.Attribute.Component<'shared.area-snapshot', false>;
    booking: Schema.Attribute.Relation<'manyToOne', 'api::booking.booking'>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::booking-table.booking-table'
    > &
      Schema.Attribute.Private;
    name: Schema.Attribute.String;
    publishedAt: Schema.Attribute.DateTime;
    seatsMax: Schema.Attribute.Integer;
    seatsMin: Schema.Attribute.Integer;
    table: Schema.Attribute.Relation<'manyToOne', 'api::table.table'>;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiBookingBooking extends Struct.CollectionTypeSchema {
  collectionName: 'bookings';
  info: {
    description: 'Core reservation record';
    displayName: 'Booking';
    pluralName: 'bookings';
    singularName: 'booking';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    activityAt: Schema.Attribute.DateTime;
    bookingCustomFields: Schema.Attribute.Relation<
      'oneToMany',
      'api::booking-custom-field.booking-custom-field'
    >;
    bookingTables: Schema.Attribute.Relation<
      'oneToMany',
      'api::booking-table.booking-table'
    >;
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    comment: Schema.Attribute.Text;
    comments: Schema.Attribute.Relation<'oneToMany', 'api::comment.comment'>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    date: Schema.Attribute.Date;
    dateTime: Schema.Attribute.DateTime;
    duration: Schema.Attribute.Integer;
    endDateTime: Schema.Attribute.DateTime;
    estimatedReadyMinutes: Schema.Attribute.Integer &
      Schema.Attribute.SetMinMax<
        {
          max: 240;
          min: 0;
        },
        number
      >;
    guest: Schema.Attribute.Component<'booking.guest', false>;
    guestFeedback: Schema.Attribute.Relation<
      'oneToOne',
      'api::guest-feedback.guest-feedback'
    >;
    internalId: Schema.Attribute.String;
    languageCode: Schema.Attribute.String;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::booking.booking'
    > &
      Schema.Attribute.Private;
    metadata: Schema.Attribute.JSON;
    note: Schema.Attribute.Text;
    noteAuthor: Schema.Attribute.String;
    openingHour: Schema.Attribute.Relation<
      'manyToOne',
      'api::opening-hour.opening-hour'
    >;
    people: Schema.Attribute.Integer & Schema.Attribute.Required;
    preOrderItems: Schema.Attribute.Relation<
      'oneToMany',
      'api::booking-pre-order-item.booking-pre-order-item'
    >;
    publishedAt: Schema.Attribute.DateTime;
    referrer: Schema.Attribute.String;
    restaurant: Schema.Attribute.Relation<
      'manyToOne',
      'api::restaurant.restaurant'
    >;
    seenByRestaurant: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<false>;
    sendNotification: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<true>;
    source: Schema.Attribute.Enumeration<
      [
        'api',
        'email',
        'facebook',
        'google',
        'import',
        'instagram',
        'message',
        'other',
        'phone',
        'walkin',
        'website',
        'she_answers',
        'collection',
      ]
    >;
    status: Schema.Attribute.Enumeration<
      [
        'request',
        'approved',
        'arrived',
        'in_delivery',
        'seated',
        'left',
        'no_show',
        'canceled',
        'waitlist',
      ]
    >;
    time: Schema.Attribute.String;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiCashSessionCashSession extends Struct.CollectionTypeSchema {
  collectionName: 'cash_sessions';
  info: {
    description: 'Till open/close reconciliation record';
    displayName: 'Cash Session';
    pluralName: 'cash-sessions';
    singularName: 'cash-session';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    closedAt: Schema.Attribute.DateTime;
    closingCash: Schema.Attribute.Decimal;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    expectedCash: Schema.Attribute.Decimal;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::cash-session.cash-session'
    > &
      Schema.Attribute.Private;
    notes: Schema.Attribute.Text;
    openedAt: Schema.Attribute.DateTime;
    openingFloat: Schema.Attribute.Decimal;
    publishedAt: Schema.Attribute.DateTime;
    restaurant: Schema.Attribute.Relation<
      'manyToOne',
      'api::restaurant.restaurant'
    >;
    terminalId: Schema.Attribute.String;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    variance: Schema.Attribute.Decimal;
  };
}

export interface ApiChoiceOptionChoiceOption
  extends Struct.CollectionTypeSchema {
  collectionName: 'choice_options';
  info: {
    description: 'Selectable option within a CustomField';
    displayName: 'Choice Option';
    pluralName: 'choice-options';
    singularName: 'choice-option';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    customField: Schema.Attribute.Relation<
      'manyToOne',
      'api::custom-field.custom-field'
    >;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::choice-option.choice-option'
    > &
      Schema.Attribute.Private;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    publishedAt: Schema.Attribute.DateTime;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiCommentComment extends Struct.CollectionTypeSchema {
  collectionName: 'comments';
  info: {
    description: 'Message thread entry on a booking';
    displayName: 'Comment';
    pluralName: 'comments';
    singularName: 'comment';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    booking: Schema.Attribute.Relation<'manyToOne', 'api::booking.booking'>;
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::comment.comment'
    > &
      Schema.Attribute.Private;
    publishedAt: Schema.Attribute.DateTime;
    role: Schema.Attribute.Enumeration<['restaurant', 'guest']>;
    sendNotification: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<false>;
    text: Schema.Attribute.Text & Schema.Attribute.Required;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiCustomFieldCustomField extends Struct.CollectionTypeSchema {
  collectionName: 'custom_fields';
  info: {
    description: 'Dynamic form fields for booking flow';
    displayName: 'Custom Field';
    pluralName: 'custom-fields';
    singularName: 'custom-field';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    activeFlows: Schema.Attribute.JSON;
    badgeColor: Schema.Attribute.String;
    bookingCustomFields: Schema.Attribute.Relation<
      'oneToMany',
      'api::booking-custom-field.booking-custom-field'
    >;
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    choiceOptions: Schema.Attribute.Relation<
      'oneToMany',
      'api::choice-option.choice-option'
    >;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    defaultOnAllOpeningHours: Schema.Attribute.Boolean;
    helptext: Schema.Attribute.String;
    isRequired: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    label: Schema.Attribute.String;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::custom-field.custom-field'
    > &
      Schema.Attribute.Private;
    name: Schema.Attribute.String;
    openingHours: Schema.Attribute.Relation<
      'manyToMany',
      'api::opening-hour.opening-hour'
    >;
    publishedAt: Schema.Attribute.DateTime;
    restaurant: Schema.Attribute.Relation<
      'manyToOne',
      'api::restaurant.restaurant'
    >;
    showAsBadge: Schema.Attribute.Boolean;
    sortIndex: Schema.Attribute.Integer;
    type: Schema.Attribute.Enumeration<
      ['string', 'number', 'checkbox', 'radio', 'selector']
    >;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiCustomerOrderCustomerOrder
  extends Struct.CollectionTypeSchema {
  collectionName: 'customer_orders';
  info: {
    description: 'Customer pickup or delivery order request';
    displayName: 'Order';
    pluralName: 'customer-orders';
    singularName: 'customer-order';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    activityAt: Schema.Attribute.DateTime;
    asap: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    comment: Schema.Attribute.Text;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    date: Schema.Attribute.Date;
    dateTime: Schema.Attribute.DateTime;
    deliveryAddress: Schema.Attribute.Text;
    deliveryChargePerKm: Schema.Attribute.Decimal &
      Schema.Attribute.SetMinMax<
        {
          min: 0;
        },
        number
      > &
      Schema.Attribute.DefaultTo<0>;
    deliveryDistanceKm: Schema.Attribute.Decimal &
      Schema.Attribute.SetMinMax<
        {
          min: 0;
        },
        number
      > &
      Schema.Attribute.DefaultTo<0>;
    deliveryFee: Schema.Attribute.Decimal &
      Schema.Attribute.SetMinMax<
        {
          min: 0;
        },
        number
      > &
      Schema.Attribute.DefaultTo<0>;
    deliveryLatitude: Schema.Attribute.Decimal;
    deliveryLocation: Schema.Attribute.String;
    deliveryLongitude: Schema.Attribute.Decimal;
    duration: Schema.Attribute.Integer;
    endDateTime: Schema.Attribute.DateTime;
    estimatedReadyMinutes: Schema.Attribute.Integer &
      Schema.Attribute.SetMinMax<
        {
          max: 240;
          min: 0;
        },
        number
      >;
    fulfillmentMethod: Schema.Attribute.Enumeration<['pickup', 'delivery']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'pickup'>;
    guest: Schema.Attribute.Component<'booking.guest', false>;
    internalId: Schema.Attribute.String;
    languageCode: Schema.Attribute.String;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::customer-order.customer-order'
    > &
      Schema.Attribute.Private;
    metadata: Schema.Attribute.JSON;
    note: Schema.Attribute.Text;
    noteAuthor: Schema.Attribute.String;
    openingHour: Schema.Attribute.Relation<
      'manyToOne',
      'api::opening-hour.opening-hour'
    >;
    people: Schema.Attribute.Integer &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<1>;
    preOrderItems: Schema.Attribute.Relation<
      'oneToMany',
      'api::booking-pre-order-item.booking-pre-order-item'
    >;
    publishedAt: Schema.Attribute.DateTime;
    referrer: Schema.Attribute.String;
    restaurant: Schema.Attribute.Relation<
      'manyToOne',
      'api::restaurant.restaurant'
    >;
    seenByRestaurant: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<false>;
    sendNotification: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<true>;
    source: Schema.Attribute.Enumeration<
      [
        'api',
        'email',
        'facebook',
        'google',
        'import',
        'instagram',
        'message',
        'other',
        'phone',
        'walkin',
        'website',
        'she_answers',
        'collection',
      ]
    >;
    status: Schema.Attribute.Enumeration<
      [
        'request',
        'approved',
        'arrived',
        'in_delivery',
        'left',
        'no_show',
        'canceled',
      ]
    > &
      Schema.Attribute.DefaultTo<'request'>;
    time: Schema.Attribute.String;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiCustomerCustomer extends Struct.CollectionTypeSchema {
  collectionName: 'customers';
  info: {
    description: 'Deduplicated CRM profile for a guest';
    displayName: 'Customer';
    pluralName: 'customers';
    singularName: 'customer';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    deliveryAddresses: Schema.Attribute.JSON;
    emails: Schema.Attribute.JSON;
    guestFeedbacks: Schema.Attribute.Relation<
      'oneToMany',
      'api::guest-feedback.guest-feedback'
    >;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::customer.customer'
    > &
      Schema.Attribute.Private;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    phones: Schema.Attribute.JSON;
    publishedAt: Schema.Attribute.DateTime;
    restaurant: Schema.Attribute.Relation<
      'manyToOne',
      'api::restaurant.restaurant'
    >;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiDevicePushTokenDevicePushToken
  extends Struct.CollectionTypeSchema {
  collectionName: 'device_push_tokens';
  info: {
    description: 'Expo push token for the sheanswers-order-receiver mobile app';
    displayName: 'Device Push Token';
    pluralName: 'device-push-tokens';
    singularName: 'device-push-token';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    deviceName: Schema.Attribute.String;
    lastSeenAt: Schema.Attribute.DateTime;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::device-push-token.device-push-token'
    > &
      Schema.Attribute.Private;
    platform: Schema.Attribute.Enumeration<['ios', 'android']> &
      Schema.Attribute.Required;
    publishedAt: Schema.Attribute.DateTime;
    restaurant: Schema.Attribute.Relation<
      'manyToOne',
      'api::restaurant.restaurant'
    >;
    token: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    user: Schema.Attribute.Relation<
      'manyToOne',
      'plugin::users-permissions.user'
    >;
  };
}

export interface ApiFloorPlanLayoutFloorPlanLayout
  extends Struct.CollectionTypeSchema {
  collectionName: 'floor_plan_layouts';
  info: {
    description: 'Named table position snapshots scoped to a date or time window';
    displayName: 'Floor Plan Layout';
    pluralName: 'floor-plan-layouts';
    singularName: 'floor-plan-layout';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    autoGenerated: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    date: Schema.Attribute.Date;
    disabledCombinations: Schema.Attribute.JSON;
    endTime: Schema.Attribute.String;
    localCombinations: Schema.Attribute.JSON;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::floor-plan-layout.floor-plan-layout'
    > &
      Schema.Attribute.Private;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    positions: Schema.Attribute.JSON;
    publishedAt: Schema.Attribute.DateTime;
    restaurant: Schema.Attribute.Relation<
      'manyToOne',
      'api::restaurant.restaurant'
    >;
    startTime: Schema.Attribute.String;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiGuestFeedbackGuestFeedback
  extends Struct.CollectionTypeSchema {
  collectionName: 'guest_feedbacks';
  info: {
    description: 'Post-visit review submitted by the guest';
    displayName: 'Guest Feedback';
    pluralName: 'guest-feedbacks';
    singularName: 'guest-feedback';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    atmosphere: Schema.Attribute.Integer;
    booking: Schema.Attribute.Relation<'oneToOne', 'api::booking.booking'>;
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    customer: Schema.Attribute.Relation<'manyToOne', 'api::customer.customer'>;
    food: Schema.Attribute.Integer;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::guest-feedback.guest-feedback'
    > &
      Schema.Attribute.Private;
    message: Schema.Attribute.Text;
    publishedAt: Schema.Attribute.DateTime;
    recommended: Schema.Attribute.Boolean;
    restaurant: Schema.Attribute.Relation<
      'manyToOne',
      'api::restaurant.restaurant'
    >;
    service: Schema.Attribute.Integer;
    submitted: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    type: Schema.Attribute.Enumeration<['booking']>;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    value: Schema.Attribute.Integer;
  };
}

export interface ApiMenuCategoryMenuCategory
  extends Struct.CollectionTypeSchema {
  collectionName: 'menu_categories';
  info: {
    description: 'POS menu category grouping menu items';
    displayName: 'Menu Category';
    pluralName: 'menu-categories';
    singularName: 'menu-category';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    description: Schema.Attribute.Text;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::menu-category.menu-category'
    > &
      Schema.Attribute.Private;
    menuItems: Schema.Attribute.Relation<
      'oneToMany',
      'api::menu-item.menu-item'
    >;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    publishedAt: Schema.Attribute.DateTime;
    restaurant: Schema.Attribute.Relation<
      'manyToOne',
      'api::restaurant.restaurant'
    >;
    sortOrder: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiMenuItemVariantMenuItemVariant
  extends Struct.CollectionTypeSchema {
  collectionName: 'menu_item_variants';
  info: {
    description: 'Size or style variant for a menu item with price delta';
    displayName: 'Menu Item Variant';
    pluralName: 'menu-item-variants';
    singularName: 'menu-item-variant';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    isAvailable: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::menu-item-variant.menu-item-variant'
    > &
      Schema.Attribute.Private;
    menuItem: Schema.Attribute.Relation<
      'manyToOne',
      'api::menu-item.menu-item'
    >;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    priceDelta: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>;
    publishedAt: Schema.Attribute.DateTime;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiMenuItemMenuItem extends Struct.CollectionTypeSchema {
  collectionName: 'menu_items';
  info: {
    description: 'Individual orderable item on the POS menu';
    displayName: 'Menu Item';
    pluralName: 'menu-items';
    singularName: 'menu-item';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    basePrice: Schema.Attribute.Decimal & Schema.Attribute.Required;
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    category: Schema.Attribute.Relation<
      'manyToOne',
      'api::menu-category.menu-category'
    >;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    deleted: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    description: Schema.Attribute.Text;
    imageUrl: Schema.Attribute.Text;
    isAvailable: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::menu-item.menu-item'
    > &
      Schema.Attribute.Private;
    modifiers: Schema.Attribute.Relation<
      'oneToMany',
      'api::menu-modifier.menu-modifier'
    >;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    prepStation: Schema.Attribute.Enumeration<
      ['kitchen', 'bar', 'grill', 'cold', 'none']
    > &
      Schema.Attribute.DefaultTo<'none'>;
    publishedAt: Schema.Attribute.DateTime;
    restaurant: Schema.Attribute.Relation<
      'manyToOne',
      'api::restaurant.restaurant'
    >;
    sortOrder: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>;
    stockCount: Schema.Attribute.Integer;
    stockTracking: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    taxClass: Schema.Attribute.Enumeration<['standard', 'reduced', 'zero']> &
      Schema.Attribute.DefaultTo<'standard'>;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    variants: Schema.Attribute.Relation<
      'oneToMany',
      'api::menu-item-variant.menu-item-variant'
    >;
  };
}

export interface ApiMenuModifierMenuModifier
  extends Struct.CollectionTypeSchema {
  collectionName: 'menu_modifiers';
  info: {
    description: 'Add-on or substitution option with optional price delta';
    displayName: 'Menu Modifier';
    pluralName: 'menu-modifiers';
    singularName: 'menu-modifier';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::menu-modifier.menu-modifier'
    > &
      Schema.Attribute.Private;
    menuItem: Schema.Attribute.Relation<
      'manyToOne',
      'api::menu-item.menu-item'
    >;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    priceDelta: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>;
    publishedAt: Schema.Attribute.DateTime;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiOpeningHourOpeningHour extends Struct.CollectionTypeSchema {
  collectionName: 'opening_hours';
  info: {
    description: 'Weekly schedule slots and special hour overrides';
    displayName: 'Opening Hour';
    pluralName: 'opening-hours';
    singularName: 'opening-hour';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    areas: Schema.Attribute.Relation<'manyToMany', 'api::area.area'>;
    bookings: Schema.Attribute.Relation<'oneToMany', 'api::booking.booking'>;
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    changeLog: Schema.Attribute.JSON;
    close: Schema.Attribute.Integer;
    closeSec: Schema.Attribute.Integer;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    customerOrders: Schema.Attribute.Relation<
      'oneToMany',
      'api::customer-order.customer-order'
    >;
    customFields: Schema.Attribute.Relation<
      'manyToMany',
      'api::custom-field.custom-field'
    >;
    day: Schema.Attribute.Integer;
    durationByPeople: Schema.Attribute.JSON;
    endDate: Schema.Attribute.Date;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::opening-hour.opening-hour'
    > &
      Schema.Attribute.Private;
    maxBookings: Schema.Attribute.Integer;
    maxBookingsInterval: Schema.Attribute.Integer;
    maxGuests: Schema.Attribute.Integer;
    maxGuestsInterval: Schema.Attribute.Integer;
    mode: Schema.Attribute.Enumeration<
      ['booking', 'order', 'delivery', 'restaurant', 'takeaway']
    >;
    name: Schema.Attribute.String;
    note: Schema.Attribute.String;
    onlyCountOnlineBookings: Schema.Attribute.Boolean;
    open: Schema.Attribute.Integer;
    openSec: Schema.Attribute.Integer;
    paymentActive: Schema.Attribute.Boolean;
    publishedAt: Schema.Attribute.DateTime;
    restaurant: Schema.Attribute.Relation<
      'manyToOne',
      'api::restaurant.restaurant'
    >;
    seatingActive: Schema.Attribute.Boolean;
    seatingDuration: Schema.Attribute.Integer;
    seatingInterval: Schema.Attribute.Integer;
    special: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    useDurationByPeople: Schema.Attribute.Boolean;
    useWaitlist: Schema.Attribute.Boolean;
  };
}

export interface ApiPosAuditLogPosAuditLog extends Struct.CollectionTypeSchema {
  collectionName: 'pos_audit_logs';
  info: {
    description: 'Immutable audit trail of POS financial actions';
    displayName: 'POS Audit Log';
    pluralName: 'pos-audit-logs';
    singularName: 'pos-audit-log';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    action: Schema.Attribute.String & Schema.Attribute.Required;
    afterState: Schema.Attribute.JSON;
    beforeState: Schema.Attribute.JSON;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    entityId: Schema.Attribute.String;
    entityType: Schema.Attribute.String;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::pos-audit-log.pos-audit-log'
    > &
      Schema.Attribute.Private;
    occurredAt: Schema.Attribute.DateTime;
    publishedAt: Schema.Attribute.DateTime;
    restaurant: Schema.Attribute.Relation<
      'manyToOne',
      'api::restaurant.restaurant'
    >;
    terminalId: Schema.Attribute.String;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiPosDaySessionPosDaySession
  extends Struct.CollectionTypeSchema {
  collectionName: 'pos_day_sessions';
  info: {
    description: 'Tracks whether a business day has been closed out';
    displayName: 'POS Day Session';
    pluralName: 'pos-day-sessions';
    singularName: 'pos-day-session';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    closedAt: Schema.Attribute.DateTime;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    date: Schema.Attribute.String & Schema.Attribute.Required;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::pos-day-session.pos-day-session'
    > &
      Schema.Attribute.Private;
    publishedAt: Schema.Attribute.DateTime;
    restaurant: Schema.Attribute.Relation<
      'manyToOne',
      'api::restaurant.restaurant'
    >;
    status: Schema.Attribute.Enumeration<['open', 'closed']> &
      Schema.Attribute.DefaultTo<'open'>;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiPosOrderItemPosOrderItem
  extends Struct.CollectionTypeSchema {
  collectionName: 'pos_order_items';
  info: {
    description: 'Line item within a POS order';
    displayName: 'POS Order Item';
    pluralName: 'pos-order-items';
    singularName: 'pos-order-item';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    course: Schema.Attribute.Enumeration<
      ['starter', 'main', 'dessert', 'drink', 'side']
    > &
      Schema.Attribute.DefaultTo<'main'>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::pos-order-item.pos-order-item'
    > &
      Schema.Attribute.Private;
    menuItem: Schema.Attribute.Relation<
      'manyToOne',
      'api::menu-item.menu-item'
    >;
    modifiers: Schema.Attribute.JSON;
    notes: Schema.Attribute.Text;
    order: Schema.Attribute.Relation<'manyToOne', 'api::pos-order.pos-order'>;
    publishedAt: Schema.Attribute.DateTime;
    quantity: Schema.Attribute.Integer &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<1>;
    seatNumber: Schema.Attribute.Integer;
    sentToKitchenAt: Schema.Attribute.DateTime;
    servedAt: Schema.Attribute.DateTime;
    status: Schema.Attribute.Enumeration<
      ['pending', 'sent', 'in_progress', 'ready', 'served', 'voided']
    > &
      Schema.Attribute.DefaultTo<'pending'>;
    taxRate: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>;
    unitPrice: Schema.Attribute.Decimal & Schema.Attribute.Required;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    variant: Schema.Attribute.Relation<
      'manyToOne',
      'api::menu-item-variant.menu-item-variant'
    >;
  };
}

export interface ApiPosOrderPosOrder extends Struct.CollectionTypeSchema {
  collectionName: 'pos_orders';
  info: {
    description: 'A table-side order open during a dining session';
    displayName: 'POS Order';
    pluralName: 'pos-orders';
    singularName: 'pos-order';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    booking: Schema.Attribute.Relation<'manyToOne', 'api::booking.booking'>;
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    closedAt: Schema.Attribute.DateTime;
    covers: Schema.Attribute.Integer;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::pos-order.pos-order'
    > &
      Schema.Attribute.Private;
    notes: Schema.Attribute.Text;
    openedAt: Schema.Attribute.DateTime;
    orderItems: Schema.Attribute.Relation<
      'oneToMany',
      'api::pos-order-item.pos-order-item'
    >;
    payments: Schema.Attribute.Relation<
      'oneToMany',
      'api::pos-payment.pos-payment'
    >;
    publishedAt: Schema.Attribute.DateTime;
    restaurant: Schema.Attribute.Relation<
      'manyToOne',
      'api::restaurant.restaurant'
    >;
    serviceMode: Schema.Attribute.Enumeration<
      ['table', 'counter', 'takeaway']
    > &
      Schema.Attribute.DefaultTo<'table'>;
    status: Schema.Attribute.Enumeration<
      ['open', 'sent', 'partially_paid', 'paid', 'voided', 'closed']
    > &
      Schema.Attribute.DefaultTo<'open'>;
    table: Schema.Attribute.Relation<'manyToOne', 'api::table.table'>;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiPosPaymentPosPayment extends Struct.CollectionTypeSchema {
  collectionName: 'pos_payments';
  info: {
    description: 'Payment tender record against a POS order';
    displayName: 'POS Payment';
    pluralName: 'pos-payments';
    singularName: 'pos-payment';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    amount: Schema.Attribute.Decimal & Schema.Attribute.Required;
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    gatewayRef: Schema.Attribute.String;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::pos-payment.pos-payment'
    > &
      Schema.Attribute.Private;
    order: Schema.Attribute.Relation<'manyToOne', 'api::pos-order.pos-order'>;
    processedAt: Schema.Attribute.DateTime;
    publishedAt: Schema.Attribute.DateTime;
    restaurant: Schema.Attribute.Relation<
      'manyToOne',
      'api::restaurant.restaurant'
    >;
    status: Schema.Attribute.Enumeration<
      ['pending', 'completed', 'failed', 'refunded']
    > &
      Schema.Attribute.DefaultTo<'pending'>;
    tenderType: Schema.Attribute.Enumeration<
      ['cash', 'card', 'digital_wallet', 'loyalty_points', 'voucher']
    > &
      Schema.Attribute.Required;
    tipAmount: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiRestaurantRestaurant extends Struct.CollectionTypeSchema {
  collectionName: 'restaurants';
  info: {
    description: 'Root restaurant entity';
    displayName: 'Restaurant';
    pluralName: 'restaurants';
    singularName: 'restaurant';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    acceptAsapOrders: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<false>;
    address: Schema.Attribute.Component<'shared.address', false>;
    apiKeys: Schema.Attribute.Relation<'oneToMany', 'api::api-key.api-key'>;
    areas: Schema.Attribute.Relation<'oneToMany', 'api::area.area'>;
    bookingPageConfig: Schema.Attribute.Relation<
      'oneToOne',
      'api::booking-page-config.booking-page-config'
    >;
    bookings: Schema.Attribute.Relation<'oneToMany', 'api::booking.booking'>;
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    cashSessions: Schema.Attribute.Relation<
      'oneToMany',
      'api::cash-session.cash-session'
    >;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    currency: Schema.Attribute.String & Schema.Attribute.DefaultTo<'EUR'>;
    customerOrders: Schema.Attribute.Relation<
      'oneToMany',
      'api::customer-order.customer-order'
    >;
    customers: Schema.Attribute.Relation<'oneToMany', 'api::customer.customer'>;
    customFields: Schema.Attribute.Relation<
      'oneToMany',
      'api::custom-field.custom-field'
    >;
    deliveryChargePerKm: Schema.Attribute.Decimal &
      Schema.Attribute.SetMinMax<
        {
          min: 0;
        },
        number
      > &
      Schema.Attribute.DefaultTo<0>;
    elevenlabsAgentId: Schema.Attribute.String;
    elevenlabsKnowledgeBaseId: Schema.Attribute.String;
    elevenlabsPhoneNumberId: Schema.Attribute.String;
    email: Schema.Attribute.Email;
    featureCustomerPage: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<false>;
    featurePOS: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    featureSheAnswers: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<false>;
    guestFeedbacks: Schema.Attribute.Relation<
      'oneToMany',
      'api::guest-feedback.guest-feedback'
    >;
    languageCode: Schema.Attribute.String;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::restaurant.restaurant'
    > &
      Schema.Attribute.Private;
    menuCategories: Schema.Attribute.Relation<
      'oneToMany',
      'api::menu-category.menu-category'
    >;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    notifyEmailOnBooking: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<true>;
    notifySmsOnChange: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<false>;
    onboardingCompleted: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<false>;
    openingHours: Schema.Attribute.Relation<
      'oneToMany',
      'api::opening-hour.opening-hour'
    >;
    phone: Schema.Attribute.String;
    plan: Schema.Attribute.Enumeration<['free', 'pro', 'enterprise']> &
      Schema.Attribute.DefaultTo<'free'>;
    planActivatedAt: Schema.Attribute.DateTime;
    posMode: Schema.Attribute.Enumeration<
      ['integrated', 'standalone', 'hybrid']
    > &
      Schema.Attribute.DefaultTo<'hybrid'>;
    posOrders: Schema.Attribute.Relation<
      'oneToMany',
      'api::pos-order.pos-order'
    >;
    publishedAt: Schema.Attribute.DateTime;
    sheAnswersAllowBookings: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<false>;
    sheAnswersAllowOrders: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<false>;
    sheAnswersMood: Schema.Attribute.String &
      Schema.Attribute.DefaultTo<'professional'>;
    sheAnswersPhoneNumber: Schema.Attribute.String;
    sheAnswersTestCallsUsed: Schema.Attribute.Integer &
      Schema.Attribute.DefaultTo<0>;
    slug: Schema.Attribute.UID<'name'>;
    ticketLogo: Schema.Attribute.Media<'images'>;
    timezoneId: Schema.Attribute.String & Schema.Attribute.DefaultTo<'UTC'>;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    user: Schema.Attribute.Relation<
      'oneToOne',
      'plugin::users-permissions.user'
    >;
  };
}

export interface ApiTableCombinationTableCombination
  extends Struct.CollectionTypeSchema {
  collectionName: 'table_combinations';
  info: {
    description: 'Named grouping of tables bookable as one unit';
    displayName: 'Table Combination';
    pluralName: 'table-combinations';
    singularName: 'table-combination';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    area: Schema.Attribute.Relation<'manyToOne', 'api::area.area'>;
    bookable: Schema.Attribute.Boolean;
    bookableOnline: Schema.Attribute.Boolean;
    bookingPriority: Schema.Attribute.Integer;
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    internalNote: Schema.Attribute.String;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::table-combination.table-combination'
    > &
      Schema.Attribute.Private;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    publishedAt: Schema.Attribute.DateTime;
    seatsMax: Schema.Attribute.Integer;
    seatsMin: Schema.Attribute.Integer;
    tables: Schema.Attribute.Relation<'manyToMany', 'api::table.table'>;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface ApiTableTable extends Struct.CollectionTypeSchema {
  collectionName: 'tables';
  info: {
    description: 'Individual bookable table within an area';
    displayName: 'Table';
    pluralName: 'tables';
    singularName: 'table';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    area: Schema.Attribute.Relation<'manyToOne', 'api::area.area'>;
    bookable: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>;
    bookableOnline: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>;
    bookingPriority: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<5>;
    bookingTables: Schema.Attribute.Relation<
      'oneToMany',
      'api::booking-table.booking-table'
    >;
    bookosId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    combinable: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>;
    combineableWith: Schema.Attribute.Relation<
      'manyToMany',
      'api::table.table'
    >;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    deleted: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    internalNote: Schema.Attribute.String;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::table.table'> &
      Schema.Attribute.Private;
    metadata: Schema.Attribute.JSON;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    publishedAt: Schema.Attribute.DateTime;
    seatsMax: Schema.Attribute.Integer;
    seatsMin: Schema.Attribute.Integer;
    shape: Schema.Attribute.Enumeration<['circle', 'square', 'rectangle']>;
    tableCombinations: Schema.Attribute.Relation<
      'manyToMany',
      'api::table-combination.table-combination'
    >;
    type: Schema.Attribute.Enumeration<['single', 'combined']>;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface PluginContentReleasesRelease
  extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_releases';
  info: {
    displayName: 'Release';
    pluralName: 'releases';
    singularName: 'release';
  };
  options: {
    draftAndPublish: false;
  };
  pluginOptions: {
    'content-manager': {
      visible: false;
    };
    'content-type-builder': {
      visible: false;
    };
  };
  attributes: {
    actions: Schema.Attribute.Relation<
      'oneToMany',
      'plugin::content-releases.release-action'
    >;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'plugin::content-releases.release'
    > &
      Schema.Attribute.Private;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    publishedAt: Schema.Attribute.DateTime;
    releasedAt: Schema.Attribute.DateTime;
    scheduledAt: Schema.Attribute.DateTime;
    status: Schema.Attribute.Enumeration<
      ['ready', 'blocked', 'failed', 'done', 'empty']
    > &
      Schema.Attribute.Required;
    timezone: Schema.Attribute.String;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface PluginContentReleasesReleaseAction
  extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_release_actions';
  info: {
    displayName: 'Release Action';
    pluralName: 'release-actions';
    singularName: 'release-action';
  };
  options: {
    draftAndPublish: false;
  };
  pluginOptions: {
    'content-manager': {
      visible: false;
    };
    'content-type-builder': {
      visible: false;
    };
  };
  attributes: {
    contentType: Schema.Attribute.String & Schema.Attribute.Required;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    entryDocumentId: Schema.Attribute.String;
    isEntryValid: Schema.Attribute.Boolean;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'plugin::content-releases.release-action'
    > &
      Schema.Attribute.Private;
    publishedAt: Schema.Attribute.DateTime;
    release: Schema.Attribute.Relation<
      'manyToOne',
      'plugin::content-releases.release'
    >;
    type: Schema.Attribute.Enumeration<['publish', 'unpublish']> &
      Schema.Attribute.Required;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface PluginI18NLocale extends Struct.CollectionTypeSchema {
  collectionName: 'i18n_locale';
  info: {
    collectionName: 'locales';
    description: '';
    displayName: 'Locale';
    pluralName: 'locales';
    singularName: 'locale';
  };
  options: {
    draftAndPublish: false;
  };
  pluginOptions: {
    'content-manager': {
      visible: false;
    };
    'content-type-builder': {
      visible: false;
    };
  };
  attributes: {
    code: Schema.Attribute.String & Schema.Attribute.Unique;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'plugin::i18n.locale'
    > &
      Schema.Attribute.Private;
    name: Schema.Attribute.String &
      Schema.Attribute.SetMinMax<
        {
          max: 50;
          min: 1;
        },
        number
      >;
    publishedAt: Schema.Attribute.DateTime;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface PluginReviewWorkflowsWorkflow
  extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_workflows';
  info: {
    description: '';
    displayName: 'Workflow';
    name: 'Workflow';
    pluralName: 'workflows';
    singularName: 'workflow';
  };
  options: {
    draftAndPublish: false;
  };
  pluginOptions: {
    'content-manager': {
      visible: false;
    };
    'content-type-builder': {
      visible: false;
    };
  };
  attributes: {
    contentTypes: Schema.Attribute.JSON &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'[]'>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'plugin::review-workflows.workflow'
    > &
      Schema.Attribute.Private;
    name: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    publishedAt: Schema.Attribute.DateTime;
    stageRequiredToPublish: Schema.Attribute.Relation<
      'oneToOne',
      'plugin::review-workflows.workflow-stage'
    >;
    stages: Schema.Attribute.Relation<
      'oneToMany',
      'plugin::review-workflows.workflow-stage'
    >;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface PluginReviewWorkflowsWorkflowStage
  extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_workflows_stages';
  info: {
    description: '';
    displayName: 'Stages';
    name: 'Workflow Stage';
    pluralName: 'workflow-stages';
    singularName: 'workflow-stage';
  };
  options: {
    draftAndPublish: false;
    version: '1.1.0';
  };
  pluginOptions: {
    'content-manager': {
      visible: false;
    };
    'content-type-builder': {
      visible: false;
    };
  };
  attributes: {
    color: Schema.Attribute.String & Schema.Attribute.DefaultTo<'#4945FF'>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'plugin::review-workflows.workflow-stage'
    > &
      Schema.Attribute.Private;
    name: Schema.Attribute.String;
    permissions: Schema.Attribute.Relation<'manyToMany', 'admin::permission'>;
    publishedAt: Schema.Attribute.DateTime;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    workflow: Schema.Attribute.Relation<
      'manyToOne',
      'plugin::review-workflows.workflow'
    >;
  };
}

export interface PluginUploadFile extends Struct.CollectionTypeSchema {
  collectionName: 'files';
  info: {
    description: '';
    displayName: 'File';
    pluralName: 'files';
    singularName: 'file';
  };
  options: {
    draftAndPublish: false;
  };
  pluginOptions: {
    'content-manager': {
      visible: false;
    };
    'content-type-builder': {
      visible: false;
    };
  };
  attributes: {
    alternativeText: Schema.Attribute.Text;
    caption: Schema.Attribute.Text;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    ext: Schema.Attribute.String;
    folder: Schema.Attribute.Relation<'manyToOne', 'plugin::upload.folder'> &
      Schema.Attribute.Private;
    folderPath: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Private &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }>;
    formats: Schema.Attribute.JSON;
    hash: Schema.Attribute.String & Schema.Attribute.Required;
    height: Schema.Attribute.Integer;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'plugin::upload.file'
    > &
      Schema.Attribute.Private;
    mime: Schema.Attribute.String & Schema.Attribute.Required;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    previewUrl: Schema.Attribute.Text;
    provider: Schema.Attribute.String & Schema.Attribute.Required;
    provider_metadata: Schema.Attribute.JSON;
    publishedAt: Schema.Attribute.DateTime;
    related: Schema.Attribute.Relation<'morphToMany'>;
    size: Schema.Attribute.Decimal & Schema.Attribute.Required;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    url: Schema.Attribute.Text & Schema.Attribute.Required;
    width: Schema.Attribute.Integer;
  };
}

export interface PluginUploadFolder extends Struct.CollectionTypeSchema {
  collectionName: 'upload_folders';
  info: {
    displayName: 'Folder';
    pluralName: 'folders';
    singularName: 'folder';
  };
  options: {
    draftAndPublish: false;
  };
  pluginOptions: {
    'content-manager': {
      visible: false;
    };
    'content-type-builder': {
      visible: false;
    };
  };
  attributes: {
    children: Schema.Attribute.Relation<'oneToMany', 'plugin::upload.folder'>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    files: Schema.Attribute.Relation<'oneToMany', 'plugin::upload.file'>;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'plugin::upload.folder'
    > &
      Schema.Attribute.Private;
    name: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }>;
    parent: Schema.Attribute.Relation<'manyToOne', 'plugin::upload.folder'>;
    path: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1;
      }>;
    pathId: Schema.Attribute.Integer &
      Schema.Attribute.Required &
      Schema.Attribute.Unique;
    publishedAt: Schema.Attribute.DateTime;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface PluginUsersPermissionsPermission
  extends Struct.CollectionTypeSchema {
  collectionName: 'up_permissions';
  info: {
    description: '';
    displayName: 'Permission';
    name: 'permission';
    pluralName: 'permissions';
    singularName: 'permission';
  };
  options: {
    draftAndPublish: false;
  };
  pluginOptions: {
    'content-manager': {
      visible: false;
    };
    'content-type-builder': {
      visible: false;
    };
  };
  attributes: {
    action: Schema.Attribute.String & Schema.Attribute.Required;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'plugin::users-permissions.permission'
    > &
      Schema.Attribute.Private;
    publishedAt: Schema.Attribute.DateTime;
    role: Schema.Attribute.Relation<
      'manyToOne',
      'plugin::users-permissions.role'
    >;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
  };
}

export interface PluginUsersPermissionsRole
  extends Struct.CollectionTypeSchema {
  collectionName: 'up_roles';
  info: {
    description: '';
    displayName: 'Role';
    name: 'role';
    pluralName: 'roles';
    singularName: 'role';
  };
  options: {
    draftAndPublish: false;
  };
  pluginOptions: {
    'content-manager': {
      visible: false;
    };
    'content-type-builder': {
      visible: false;
    };
  };
  attributes: {
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    description: Schema.Attribute.String;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'plugin::users-permissions.role'
    > &
      Schema.Attribute.Private;
    name: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 3;
      }>;
    permissions: Schema.Attribute.Relation<
      'oneToMany',
      'plugin::users-permissions.permission'
    >;
    publishedAt: Schema.Attribute.DateTime;
    type: Schema.Attribute.String & Schema.Attribute.Unique;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    users: Schema.Attribute.Relation<
      'oneToMany',
      'plugin::users-permissions.user'
    >;
  };
}

export interface PluginUsersPermissionsUser
  extends Struct.CollectionTypeSchema {
  collectionName: 'up_users';
  info: {
    displayName: 'User';
    name: 'user';
    pluralName: 'users';
    singularName: 'user';
  };
  options: {
    draftAndPublish: false;
  };
  attributes: {
    blocked: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    confirmationToken: Schema.Attribute.String & Schema.Attribute.Private;
    confirmed: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>;
    createdAt: Schema.Attribute.DateTime;
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    email: Schema.Attribute.Email &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 6;
      }>;
    fullName: Schema.Attribute.String;
    locale: Schema.Attribute.String & Schema.Attribute.Private;
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'plugin::users-permissions.user'
    > &
      Schema.Attribute.Private;
    password: Schema.Attribute.Password &
      Schema.Attribute.Private &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 6;
      }>;
    provider: Schema.Attribute.String;
    publishedAt: Schema.Attribute.DateTime;
    resetPasswordToken: Schema.Attribute.String & Schema.Attribute.Private;
    role: Schema.Attribute.Relation<
      'manyToOne',
      'plugin::users-permissions.role'
    >;
    updatedAt: Schema.Attribute.DateTime;
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> &
      Schema.Attribute.Private;
    username: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 3;
      }>;
  };
}

declare module '@strapi/strapi' {
  export module Public {
    export interface ContentTypeSchemas {
      'admin::api-token': AdminApiToken;
      'admin::api-token-permission': AdminApiTokenPermission;
      'admin::permission': AdminPermission;
      'admin::role': AdminRole;
      'admin::session': AdminSession;
      'admin::transfer-token': AdminTransferToken;
      'admin::transfer-token-permission': AdminTransferTokenPermission;
      'admin::user': AdminUser;
      'api::api-key.api-key': ApiApiKeyApiKey;
      'api::area.area': ApiAreaArea;
      'api::booking-custom-field.booking-custom-field': ApiBookingCustomFieldBookingCustomField;
      'api::booking-page-config.booking-page-config': ApiBookingPageConfigBookingPageConfig;
      'api::booking-pre-order-item.booking-pre-order-item': ApiBookingPreOrderItemBookingPreOrderItem;
      'api::booking-table.booking-table': ApiBookingTableBookingTable;
      'api::booking.booking': ApiBookingBooking;
      'api::cash-session.cash-session': ApiCashSessionCashSession;
      'api::choice-option.choice-option': ApiChoiceOptionChoiceOption;
      'api::comment.comment': ApiCommentComment;
      'api::custom-field.custom-field': ApiCustomFieldCustomField;
      'api::customer-order.customer-order': ApiCustomerOrderCustomerOrder;
      'api::customer.customer': ApiCustomerCustomer;
      'api::device-push-token.device-push-token': ApiDevicePushTokenDevicePushToken;
      'api::floor-plan-layout.floor-plan-layout': ApiFloorPlanLayoutFloorPlanLayout;
      'api::guest-feedback.guest-feedback': ApiGuestFeedbackGuestFeedback;
      'api::menu-category.menu-category': ApiMenuCategoryMenuCategory;
      'api::menu-item-variant.menu-item-variant': ApiMenuItemVariantMenuItemVariant;
      'api::menu-item.menu-item': ApiMenuItemMenuItem;
      'api::menu-modifier.menu-modifier': ApiMenuModifierMenuModifier;
      'api::opening-hour.opening-hour': ApiOpeningHourOpeningHour;
      'api::pos-audit-log.pos-audit-log': ApiPosAuditLogPosAuditLog;
      'api::pos-day-session.pos-day-session': ApiPosDaySessionPosDaySession;
      'api::pos-order-item.pos-order-item': ApiPosOrderItemPosOrderItem;
      'api::pos-order.pos-order': ApiPosOrderPosOrder;
      'api::pos-payment.pos-payment': ApiPosPaymentPosPayment;
      'api::restaurant.restaurant': ApiRestaurantRestaurant;
      'api::table-combination.table-combination': ApiTableCombinationTableCombination;
      'api::table.table': ApiTableTable;
      'plugin::content-releases.release': PluginContentReleasesRelease;
      'plugin::content-releases.release-action': PluginContentReleasesReleaseAction;
      'plugin::i18n.locale': PluginI18NLocale;
      'plugin::review-workflows.workflow': PluginReviewWorkflowsWorkflow;
      'plugin::review-workflows.workflow-stage': PluginReviewWorkflowsWorkflowStage;
      'plugin::upload.file': PluginUploadFile;
      'plugin::upload.folder': PluginUploadFolder;
      'plugin::users-permissions.permission': PluginUsersPermissionsPermission;
      'plugin::users-permissions.role': PluginUsersPermissionsRole;
      'plugin::users-permissions.user': PluginUsersPermissionsUser;
    }
  }
}
