# Daiù and Tuscé onboarding audit — 2026-11-09

Status: both accounts enabled for browser testing; neither restaurant is verified ready for live orders.

## Verified and completed

- Both supplied account credentials authenticate successfully against the production API; owner-scoped restaurant lookup returns the correct restaurant. Accounts are confirmed and unblocked. Restaurant application: https://app.sheanswers.com (not app.answer.com).
- Daiù: imported 64 food items across 6 categories and 7 paid extra/dough options from the official Italian PDF linked in the onboarding task. Prices deliberately follow this source rather than delivery-platform listings.
- Tuscé: imported all 33 pizzas and 32 paid extras from the knowledge base uploaded by Paolo to its existing ElevenLabs agent.
- Verified public agent-menu responses contain all 64 / 33 food items, positive prices and no missing pagination. Verified Margherita at EUR 6 / EUR 4.50 with 7 / 32 attached options respectively.
- Both agents use the Da Sando voice and Italian language/greetings. Daiù previously started in English.
- Both agents have six restaurant-scoped tools targeting the production backend; live get_menu now sees the imported menu.
- Daiù restaurant information knowledge base added and linked. Address and published flat delivery fee saved. The PDF states EUR 1.50 delivery and EUR 10 product minimum; minimum enforcement awaits coverage configuration.
- Tuscé existing knowledge-base and assigned phone references synchronized to its restaurant record. Existing custom prompt retained.
- Ordering-page configurations created disabled, with reservations and ordering disabled pending confirmed operating rules. Onboarding completion flags are now true to permit dashboard/browser-test access, per the user’s web-testing scope. This is not a live-service readiness certification.

## Still required

- Confirm pickup/delivery schedules for both restaurants. Daiù has no confirmed hours. Tuscé prompt proposes Tue–Fri/Sun 19:00–22:00 and Sat 19:00–23:00, Monday closed, but explicitly labels fulfillment hours DA CONFERMARE.
- Confirm delivery towns, minimums and fees. Tuscé KB says free local delivery but does not define the service boundary; its prompt says the fee depends on town.
- Phone provisioning is excluded by the user: do not assign Daiù a number. Tuscé’s pre-existing phone assignment was left unchanged. Phone routing and human-transfer tests are outside the current browser-testing scope.
- Confirm scope of dough/extra availability for calzoni, maxi and sandwiches. Daiù paid options are currently linked to traditional and gourmet pizzas; no unsupported dietary applicability was inferred.
- Confirm any drinks/desserts not in the provided sources, Tuscé offer applicability, slot capacity and staff transfer numbers.
- Complete a coordinated test order, incoming call, receiver notification/sound, background/locked-device delivery, and actual terminal print before claiming end-to-end readiness. No customer messages, test orders or outbound calls were sent during this audit.
- Enable ordering/customer pages only after required settings are populated and validated. The dashboard onboarding gate has already been cleared for browser testing.

## Sources

- Daiù task: https://app.clickup.com/t/869fndg6k
- Official Daiù PDF: https://cdn.website.dish.co/media/8d/53/6077880/Menu.pdf
- Official website: https://daiu.eatbu.com/
- Tuscé task: https://app.clickup.com/t/869fnfxnt (image attachment unavailable)
- Tuscé source: ElevenLabs knowledge base FlkhppFanwRo7gcyMk4l, Menu Tusce' Pizza, created by Paolo; 33 pizzas plus extras.
- Local source transcriptions: daiu-menu-source-2026-11-09.txt and tusce-menu-source-2026-11-09.json.

## Earlier scope audit

Before the user clarified the two new restaurants, Da Sando and L’Amalfitana were inspected. Both have menus and assigned live-agent phones. Their missing restaurant phone references were corrected from the verified ElevenLabs assignments. No schedules or custom prompts were changed. Their notification issue and new receipt requests were not resolved by this onboarding work.

## Browser testing follow-up

User instruction: continue with available data and use web testing; do not assign a phone number.

- Set onboardingCompleted=true and featureSheAnswers=true on both restaurant records, keeping featureCustomerPage=false and public ordering disabled.
- Reauthenticated both accounts and verified owner-scoped dashboard records expose the updated flags.
- Called the owner-authenticated /api/she-answers/signed-url endpoint once per account. Both returned HTTP 200 and a signed browser voice-session URL. URLs and JWTs were not printed or persisted.
- These checks each consume one test-session allowance on the free plan. No actual audio conversation, order or outbound call was initiated.
- Browser entry point: https://app.sheanswers.com/she-answers . Sign in, allow microphone access and start a test conversation.
- Menus and conversation access are testable now. Order completion remains unavailable until confirmed operating rules are configured.
