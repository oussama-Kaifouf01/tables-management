import type { ElevenLabsServerTool } from './elevenlabs';

export function buildSheAnswersServerTools(
  strapiPublicBase: string,
  restaurantSlug: string,
  options: { allowBookings?: boolean; allowOrders?: boolean } = {},
): ElevenLabsServerTool[] {
  const tools: ElevenLabsServerTool[] = [];
  const usesDaSandoOrderNumbers = restaurantSlug.trim().toLowerCase() === 'da-sando';
  const usesTownOnlyDeliveryValidation = restaurantSlug.trim().toLowerCase() === 'lamalfitana';

  if (options.allowBookings === true) {
    tools.push({
      name: 'check_availability',
      description: `Check available booking time slots for a given date and party size. Always call this before confirming a time slot. The restaurant slug is always "${restaurantSlug}" - do not ask the caller for it.`,
      url: `${strapiPublicBase}/api/public/availability`,
      method: 'GET',
      parameters: [
        { name: 'slug', type: 'string', description: `Restaurant slug - always use: ${restaurantSlug}`, required: true },
        { name: 'date', type: 'string', description: 'Date in YYYY-MM-DD format', required: true },
        { name: 'people', type: 'number', description: 'Number of guests', required: true },
        {
          name: 'time',
          type: 'string',
          description:
            "Caller's preferred time in HH:MM 24-hour format. The response includes data.requestedSlot for the requested time and data.availableSlots for alternatives.",
          required: false,
        },
      ],
    });

    tools.push({
      name: 'create_booking',
      description: `Create a reservation after confirming all details with the guest. Always call check_availability first. The restaurantSlug is always "${restaurantSlug}".`,
      url: `${strapiPublicBase}/api/public/reservations`,
      method: 'POST',
      parameters: [
        { name: 'restaurantSlug', type: 'string', description: `Restaurant slug - always use: ${restaurantSlug}`, required: true },
        { name: 'date', type: 'string', description: 'Date in YYYY-MM-DD format', required: true },
        { name: 'time', type: 'string', description: 'Time in HH:MM 24-hour format', required: true },
        { name: 'people', type: 'number', description: 'Number of guests', required: true },
        { name: 'guestName', type: 'string', description: "Guest's full name", required: true },
        { name: 'guestPhone', type: 'string', description: "Guest's phone number", required: true },
        { name: 'guestEmail', type: 'string', description: "Guest's email address (optional)", required: false },
        { name: 'message', type: 'string', description: 'Special requests or notes from the guest (optional)', required: false },
        { name: 'source', type: 'string', description: 'Always use "she_answers"', required: true },
        { name: 'acceptedTerms', type: 'boolean', description: 'Always use true', required: true },
        {
          name: 'tableDocumentIds',
          type: 'string',
          description: 'Comma-separated table documentId(s) from the chosen check_availability slot.',
          required: true,
        },
      ],
    });
  }

  if (options.allowOrders === true) {
    tools.push({
      name: 'get_menu',
      description: `Fetch the compact live menu for this restaurant. An unfiltered call returns the entire available menu in one response, regardless of page or pageSize, and meta.hasMore is false. Use q or category to narrow the menu for a targeted lookup; those filtered results may be paginated, so use page when meta.hasMore is true. Returns data[].id, name, description, price, optional soldByWeight, priceUnit, minimumWeightGrams and estimatedWeightGramsPerPiece, regularPrice and promotion, includes, variants, and optionGroupId, plus top-level optionGroups. Use description to answer questions about an item's ingredients or composition; it is null when the restaurant has not supplied one. Treat price as the authoritative current price to quote and charge. For soldByWeight items, priceUnit is kg and both item and variant prices are per kilogram; never accept less than minimumWeightGrams when it is present. If the caller gives a piece count, only estimate grams when estimatedWeightGramsPerPiece is present. Explain that weighted prices are estimates until weighing and are paid at collection. When promotion is present, regularPrice is the non-promotional price and promotion.label describes the active offer. Always call this before answering questions about menu prices, discounts, promotions, ingredients, or composition, and before discussing menu items or creating an order. Always send the order's local date, using currentDate from check_order_settings for an order today and the requested date for a scheduled order; send the order time when known. Quote the returned price, never regularPrice, while a promotion is active. The restaurant slug is always "${restaurantSlug}".`,
      url: `${strapiPublicBase}/api/public/agent-menu`,
      method: 'GET',
      parameters: [
        { name: 'slug', type: 'string', description: `Restaurant slug - always use: ${restaurantSlug}`, required: true },
        { name: 'date', type: 'string', description: 'Order date in YYYY-MM-DD format in the restaurant timezone. For an order today, use currentDate from check_order_settings.', required: false },
        { name: 'time', type: 'string', description: 'Order time in HH:MM 24-hour format when known, used for time-limited promotions.', required: false },
        { name: 'q', type: 'string', description: 'Optional search text for an item, deal, topping, or menu section, e.g. "arancini", "dessert", "pizza"', required: false },
        { name: 'category', type: 'string', description: 'Optional category/section name from meta.categories, e.g. "Pizza", "Desserts", "Drinks"', required: false },
        { name: 'page', type: 'number', description: 'Optional page number for filtered searches when meta.hasMore is true; ignored for a full-menu request.', required: false },
        { name: 'pageSize', type: 'number', description: 'Optional page size for filtered searches, maximum 250; ignored for a full-menu request.', required: false },
      ],
    });

    tools.push({
      name: 'check_order_settings',
      description: `Check pickup and delivery settings, local date/time, ASAP availability, and delivery fees/minimums by town. For delivery, use the returned deliveryZones to quote the destination's fee and minimum. The restaurant slug is always "${restaurantSlug}".`,
      url: `${strapiPublicBase}/api/public/order-settings`,
      method: 'GET',
      parameters: [
        { name: 'slug', type: 'string', description: `Restaurant slug - always use: ${restaurantSlug}`, required: true },
      ],
    });

    tools.push({
      name: 'lookup_customer',
      description: `Look up a returning customer by phone number for this restaurant. Use this after collecting or confirming the caller's phone number and before asking for a delivery address. The response includes data.defaultDeliveryAddress as the most recently used saved address when available, plus data.deliveryAddresses for recent addresses. If a saved delivery address is returned, ask the caller whether to use it instead of asking them to repeat it. The restaurant slug is always "${restaurantSlug}".`,
      url: `${strapiPublicBase}/api/public/customer-profile`,
      method: 'GET',
      parameters: [
        { name: 'slug', type: 'string', description: `Restaurant slug - always use: ${restaurantSlug}`, required: true },
        { name: 'phone', type: 'string', description: "Caller's phone number in the best normalized format available", required: true },
      ],
    });

    tools.push({
      name: 'check_order_availability',
      description: `Check pickup or delivery order time slots for a date, including whether an ASAP order can be accepted in the current capacity slot. For ASAP, use currentDate returned by check_order_settings. The restaurant slug is always "${restaurantSlug}".`,
      url: `${strapiPublicBase}/api/public/order-availability`,
      method: 'GET',
      parameters: [
        { name: 'slug', type: 'string', description: `Restaurant slug - always use: ${restaurantSlug}`, required: true },
        { name: 'date', type: 'string', description: 'Date in YYYY-MM-DD format', required: true },
        { name: 'fulfillmentMethod', type: 'string', description: 'Use "pickup" for collection or "delivery" for delivery', required: true },
      ],
    });

    tools.push({
      name: 'validate_address',
      description: usesTownOnlyDeliveryValidation
        ? `Collect the street, building number, and town, then call this tool. For L'Amalfitana, the caller-provided street and number are accepted without map matching; only the town is checked against delivery zones. Use data.formattedAddress and data.town in create_order; coordinates are not required. If inDeliveryZone is false, offer pickup and do not create a delivery order. If minimumOrder is returned, ensure the discounted item subtotal meets it before confirming. The restaurant slug is always "${restaurantSlug}".`
        : `Validate a delivery street address before creating a delivery order. Ask for the street, building number, and town, then call this tool. The response includes driving distance in data.distanceKm and the calculation source in data.distanceMethod. Use data.formattedAddress, data.town, data.lat, and data.lng in create_order. If found is false, ask the caller to repeat or spell the street. If inDeliveryZone is false, offer pickup and do not create a delivery order. If minimumOrder is returned, ensure the discounted item subtotal meets it before confirming. The restaurant slug is always "${restaurantSlug}".`,
      url: `${strapiPublicBase}/api/public/validate-address`,
      method: 'POST',
      parameters: [
        { name: 'restaurantSlug', type: 'string', description: `Restaurant slug - always use: ${restaurantSlug}`, required: true },
        { name: 'town', type: 'string', description: 'Destination town or hamlet as spoken by the caller', required: true },
        { name: 'street', type: 'string', description: 'Street name as spoken by the caller', required: true },
        { name: 'number', type: 'string', description: 'Building number as spoken by the caller', required: true },
      ],
    });

    tools.push({
      name: 'create_order',
      description: usesTownOnlyDeliveryValidation
        ? `Create a pickup or delivery menu order after confirming all details with the caller. Always call get_menu first. For delivery, call validate_address and pass its formatted address and town; coordinates are not required for L'Amalfitana. If the server rejects the subtotal for a zone minimum, offer to add items or switch to pickup. The restaurantSlug is always "${restaurantSlug}".`
        : `Create a pickup or delivery menu order after confirming all details with the caller. Always call get_menu first. For delivery, call validate_address and pass its formatted address, town, and coordinates. If the server rejects the subtotal for a zone minimum, offer to add items or switch to pickup. The restaurantSlug is always "${restaurantSlug}".`,
      url: `${strapiPublicBase}/api/public/orders`,
      method: 'POST',
      parameters: [
        { name: 'restaurantSlug', type: 'string', description: `Restaurant slug - always use: ${restaurantSlug}`, required: true },
        { name: 'date', type: 'string', description: 'Scheduled order date. Send exactly YYYY-MM-DD. Do not send this for ASAP orders.', required: false },
        { name: 'time', type: 'string', description: 'Scheduled pickup or delivery time. Send exactly HH:MM in 24-hour format. Do not send this for ASAP orders.', required: false },
        { name: 'people', type: 'number', description: 'Always use 1 for menu orders', required: true },
        { name: 'bookingKind', type: 'string', description: 'Always use "order"', required: true },
        { name: 'fulfillmentMethod', type: 'string', description: 'Use "pickup" or "delivery"', required: true },
        { name: 'asap', type: 'boolean', description: 'true when the caller asked for ASAP. Before creating an ASAP order, call check_order_availability for currentDate and the selected fulfillmentMethod; only proceed when asapAvailable is true.', required: false },
        {
          name: 'guestName',
          type: 'string',
          description: usesDaSandoOrderNumbers
            ? 'Do not send for Da-sando phone orders; the backend assigns Order 1 through Order 99.'
            : "Guest's full name",
          required: !usesDaSandoOrderNumbers,
        },
        { name: 'guestPhone', type: 'string', description: "Guest's phone number", required: true },
        { name: 'guestEmail', type: 'string', description: "Guest's email address (optional)", required: false },
        { name: 'deliveryAddress', type: 'string', description: 'Full delivery address. Required for delivery orders.', required: false },
        { name: 'deliveryTown', type: 'string', description: 'Validated destination town or hamlet for a delivery order.', required: false },
        { name: 'deliveryLocation', type: 'string', description: 'Optional map link or delivery location detail. Required only when delivery is charged per km, not when the restaurant has a flat delivery fee.', required: false },
        { name: 'deliveryLatitude', type: 'number', description: 'Optional delivery latitude. Required only when the restaurant charges delivery per km.', required: false },
        { name: 'deliveryLongitude', type: 'number', description: 'Optional delivery longitude. Required only when the restaurant charges delivery per km.', required: false },
        { name: 'message', type: 'string', description: 'Order notes or special requests (optional)', required: false },
        { name: 'source', type: 'string', description: 'Always use "she_answers"', required: true },
        { name: 'acceptedTerms', type: 'boolean', description: 'Always use true', required: true },
        {
          name: 'preOrderItems',
          type: 'string',
          description: 'JSON string array, e.g. [{"menuItemDocumentId":"MABC123","quantity":2,"notes":"No onions"}], where menuItemDocumentId is the short item id from get_menu. For soldByWeight items include positive integer weightGrams and keep quantity at 1. For piece counts, convert only with the configured estimatedWeightGramsPerPiece returned by get_menu. These amounts are estimates; final price is confirmed after weighing and paid at collection. For variants use the short variantDocumentId from get_menu variants. For meal deals, modifiers, toppings, extras, or included choices use selectedOptions under the parent item, e.g. [{"menuItemDocumentId":"MABC123","quantity":1,"selectedOptions":[{"name":"Add Pepperoni"}]}]. Never send toppings/extras as standalone parent items. Use notes for removals or item-specific notes.',
          required: true,
        },
      ],
    });
  }

  for (const tool of tools) {
    if (tool.name === 'create_order' || tool.name === 'create_booking') {
      tool.parameters!.push({ name: 'conversationId', type: 'string', description: '', required: false, dynamicVariable: 'system__conversation_id' });
    }
    for (const param of tool.parameters ?? []) {
      if (param.name === 'slug' || param.name === 'restaurantSlug') param.constantValue = restaurantSlug;
    }
  }
  return tools;
}

export function toElevenLabsWebhookTools(tools: ElevenLabsServerTool[]) {
  return tools.map((tool) => {
    const params = tool.parameters || [];
    const properties = Object.fromEntries(
      params.map((param) => [param.name, param.constantValue !== undefined
        ? { type: param.type, constant_value: param.constantValue }
        : param.dynamicVariable
          ? { type: param.type, dynamic_variable: param.dynamicVariable }
          : { type: param.type, description: param.description }]),
    );
    const required = params.filter((param) => param.required).map((param) => param.name);
    return {
      type: 'webhook',
      name: tool.name,
      description: tool.description,
      api_schema: {
        url: tool.url,
        method: tool.method,
        query_params_schema: tool.method === 'GET' ? { properties, required } : undefined,
        request_body_schema: tool.method === 'POST' ? { type: 'object', properties, required } : undefined,
      },
    };
  });
}
