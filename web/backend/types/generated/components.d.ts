import type { Schema, Struct } from '@strapi/strapi';

export interface BookingGuest extends Struct.ComponentSchema {
  collectionName: 'components_booking_guests';
  info: {
    description: '';
    displayName: 'Guest';
    icon: 'user';
  };
  attributes: {
    email: Schema.Attribute.Email;
    name: Schema.Attribute.String & Schema.Attribute.Required;
    notificationEmail: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<false>;
    notificationSms: Schema.Attribute.Boolean &
      Schema.Attribute.DefaultTo<false>;
    phone: Schema.Attribute.String;
  };
}

export interface SharedAddress extends Struct.ComponentSchema {
  collectionName: 'components_shared_addresses';
  info: {
    description: '';
    displayName: 'Address';
    icon: 'pinMap';
  };
  attributes: {
    address1: Schema.Attribute.String;
    address2: Schema.Attribute.String;
    address3: Schema.Attribute.String;
    city: Schema.Attribute.String;
    country: Schema.Attribute.String;
    countryCode: Schema.Attribute.String;
    latitude: Schema.Attribute.Decimal;
    longitude: Schema.Attribute.Decimal;
    postalCode: Schema.Attribute.Integer;
  };
}

export interface SharedAreaSnapshot extends Struct.ComponentSchema {
  collectionName: 'components_shared_area_snapshots';
  info: {
    description: '';
    displayName: 'Area Snapshot';
    icon: 'layout';
  };
  attributes: {
    bookingPriority: Schema.Attribute.Integer;
    bookosId: Schema.Attribute.String;
    internalNote: Schema.Attribute.String;
    name: Schema.Attribute.String;
  };
}

declare module '@strapi/strapi' {
  export module Public {
    export interface ComponentSchemas {
      'booking.guest': BookingGuest;
      'shared.address': SharedAddress;
      'shared.area-snapshot': SharedAreaSnapshot;
    }
  }
}
