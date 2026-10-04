# Data Model

This is a practical overview of the main Strapi content types.

## Restaurant

Key fields:

- `documentId`
- `name`
- `slug`
- `currency`
- `languageCode`
- `timezoneId`
- `address`
- `acceptAsapOrders`
- `deliveryFlatFee`
- `deliveryChargePerKm`
- `featureSheAnswers`
- `featureCustomerPage`
- `featurePOS`
- `sheAnswersAllowBookings`
- `sheAnswersAllowOrders`
- `elevenlabsAgentId`
- `bookingPageConfig`

## Booking Page Config

Controls the public customer page:

- `enabled`
- `allowReservations`
- `allowPreOrder`
- `allowCollectionOrders`
- `allowScheduledCollectionOrders`
- `scheduledOrderLeadMinutes`
- `termsAndConditions`
- `requireTerms`
- `customQuestions`
- `coverImage`
- `logo`

## Opening Hour

Key fields:

- `mode`: `booking`, `order`, `delivery`, `restaurant`, or `takeaway`.
- `day`: 1 is Monday through 7 is Sunday.
- `open`, `close`: integer HHMM, for example `1700`.
- `special`: schedule override flag.
- `seatingInterval`
- `seatingDuration`

Scheduling rules:

- Reservations use `booking` or `restaurant`.
- Pickup orders use `order` or `takeaway`.
- Delivery orders use `delivery`.

## Booking

Reservation record:

- `date`, `time`, `dateTime`, `endDateTime`
- `people`, `duration`
- `status`
- `source`
- `guest`
- `bookingTables`
- `preOrderItems`
- `openingHour`

## Customer Order

Public/phone order record:

- `date`, `time`, `dateTime`, `endDateTime`
- `fulfillmentMethod`
- `asap`
- `deliveryAddress`, `deliveryLocation`
- `deliveryLatitude`, `deliveryLongitude`
- `deliveryDistanceKm`
- `deliveryFee`
- `deliveryFlatFee`
- `deliveryChargePerKm`
- `status`
- `guest`
- `preOrderItems`
- `estimatedReadyMinutes`

## Customer

Deduplicated restaurant CRM profile used for returning-customer recognition:

- `name`
- `emails`
- `phones`
- `deliveryAddresses`: recent delivery addresses, newest first after order creation.

## PWA Install

Restaurant customer-page app install record:

- `installId`: browser-generated restaurant-specific install identifier.
- `restaurant`
- `platform`, `displayMode`, `source`
- `firstInstalledAt`, `lastSeenAt`, `launchCount`
- `customerName`, `customerPhone`, `customerEmail`: optional; filled after the installed app submits an order or reservation.

## Menu

Menu data is split across:

- `menu-category`
- `menu-item`
- `menu-item-variant`
- `menu-modifier`

Voice and public order flows must use live menu `documentId` values.

## Device Push Token

Stores receiver app push tokens:

- Expo token.
- Native token.
- Device id/name.
- Platform.
- App version.
- Restaurant relation.
- User relation.

