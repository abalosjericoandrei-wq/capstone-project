# Module directory

Use Find on a route, component or subject. All groups have repository implementations. Exceptions and limits are listed per group. Roles indicate audience, see [permissions](PERMISSIONS.md) for gates. Use [rules](BUSINESS_RULES.md) for domain decisions, [RPC map](DATABASE.md) for contracts and [state](CURRENT_STATE.md) for gaps. Migration numbers use the final three digits. Tests are related entry points, not a claim of complete coverage.

Paths below are relative to `admin-app/`. Route rows give the exact entry file and selected imported UI symbols. Open that entry for other dependencies. Shared shell, guards and query hooks are described in [architecture](ARCHITECTURE.md).

## Identity

Visitor, customer, staff — Session and MFA redirects. Test expired cookies.

- `/login` → `app/(global)/login/page.tsx` `LoginPageContent`
- `/secret/login` → `app/(global)/secret/login/page.tsx` `LoginPageContent`
- `/register` → `app/(global)/register/page.tsx` `AuthPageLayout`, `RegisterForm`
- `/forgot-password` → `app/(global)/forgot-password/page.tsx` `ForgotPasswordForm`
- `/reset-password` → `app/(global)/reset-password/page.tsx` `AuthenticatorSignIn`, `ResetPasswordForm`
- `/verify-authenticator` → `app/(global)/verify-authenticator/page.tsx` `AuthPageLayout`, `AuthenticatorSignIn`
- `/verify-email` → `app/(global)/verify-email/page.tsx` `AuthPageLayout`, `EmailVerificationForm`
- `/no-access` → `app/(global)/no-access/page.tsx` `SignOutButton`
- `/auth/callback` → `app/(global)/auth/callback/route.ts`
- `/auth/confirm` → `app/(global)/auth/confirm/route.ts`
- Follow `components/auth/AuthProvider.tsx`, `components/auth/LoginForm.tsx`, `data/auth/guards.ts`, `data/auth/session-lifecycle.ts`, `data/actions/auth.ts`, `data/actions/mfa.ts`
- Records `users`, `roles`, `password_login_attempts`. SQL 1–6,156.
- Tests `tests/auth-portals.spec.mjs`, `tests/password-auth-rate-limits.spec.mjs`

## Account

Signed-in owner — Account contact and verification. Avoid identity merges.

- `/profile` → `app/(customer)/profile/page.tsx` `AccountSecurityCards`, `AccountTabs`, `CustomerProfileQuery`
- `/settings` → `app/(customer)/settings/page.tsx`
- `/admin/profile` → `app/(admin)/admin/profile/page.tsx` `AdminPageHeader`, `AccountSecurityCards`, `AccountTabs`, `AdminProfileContent`
- Follow `components/auth/AccountSecurityCards.tsx`, `data/actions/profile.ts`, `data/actions/phone-verification.ts`
- Records `users`, `phone_verification_challenges`. SQL 98–99,105–107,149–150. Sample calls `save_customer_profile`
- Tests `tests/profile-contact.spec.mjs`, `tests/verified-phone-ownership.spec.mjs`

## Discovery

Public — Public discovery and stock hints. Recheck at checkout.

- `/` → `app/(storefront)/(home)/page.tsx` `StorefrontHomePage`, `StorefrontPermissionNotice`
- `/shop` → `app/(storefront)/shop/(catalog)/page.tsx` `ShopCatalogSkeleton`, `ShopProductBrowser`
- `/catalog` → `app/(storefront)/catalog/page.tsx`
- `/shop/view-product/[slug]` → `app/(storefront)/shop/view-product/[slug]/page.tsx` `ProductDetailQuery`
- Follow `data/commerce/catalog.ts`, `data/commerce/storefront-home.ts`, `data/commerce/storefront-catalog-client.ts`, `components/layout/StorefrontMobileNavigation.tsx`
- Records `products`, `product_variants`, `branch_inventory`. SQL 33,131,139–141,176–178. Sample calls `storefront_home_reviews`
- Tests `tests/storefront-catalog-pagination.spec.mjs`

## Help and policies

Public and authorized staff — Policy versions and help visibility. Check cache invalidation.

- `/help` → `app/(storefront)/help/page.tsx` `HelpCenter`
- `/admin/help` → `app/(admin)/admin/help/page.tsx` `HelpCenter`
- `/privacy` → `app/(storefront)/privacy/page.tsx`
- `/terms` → `app/(storefront)/terms/page.tsx`
- `/return-policy` → `app/(storefront)/return-policy/page.tsx`
- Follow `data/help/admin-help-topics.ts`, `data/help/customer-help-topics.ts`, `data/actions/legal-policies.ts`
- Records `storefront_legal_policy_versions`. SQL 75–76,133–136.
- Tests `tests/help-center.spec.ts`, `tests/staff-guide.spec.mjs`, `tests/current-legal-policy.spec.mjs`

## Cart and checkout

Customer — Verification and submission. Asset endpoints serve scanner dependencies.

- `/cart` → `app/(customer)/cart/page.tsx` `CartContents`
- `/checkout` → `app/(storefront)/checkout/(form)/page.tsx` `CheckoutOptionsQuery`
- `/checkout/success` → `app/(storefront)/checkout/success/page.tsx` `OrderStatusBadge`, `CustomerConfirmationCard`, `Button`
- `/api/checkout/face/[asset]` → `app/api/checkout/face/[asset]/route.ts`
- `/api/checkout/ocr/[asset]` → `app/api/checkout/ocr/[asset]/route.ts`
- Follow `components/cart/CartProvider.tsx`, `components/checkout/CheckoutShell.tsx`, `data/actions/commerce-checkout.ts`, `data/commerce/checkout-face-comparison.ts`, `data/commerce/checkout-id-ocr.ts`
- Records `checkout_submissions`, `order_documents`, `orders`. SQL 98–104,169–176,183–186. Sample calls `create_checkout_order`, `save_first_checkout_address`, `attach_order_payment_proof`
- Tests `tests/cart-stock.spec.mjs`, `tests/checkout-submissions.spec.mjs`, `tests/checkout-scanner.spec.mjs`

## Purchases

Customer owner — History, payment evidence and printable receipt. Exclude staff metadata.

- `/orders` → `app/(customer)/orders/(list)/page.tsx` `CustomerOrdersView`
- `/orders/[orderId]` → `app/(customer)/orders/[orderId]/page.tsx` `CustomerOrderDetailQuery`
- `/orders/[orderId]/receipt` → `app/(customer)/orders/[orderId]/receipt/page.tsx` `CustomerReceiptQuery`
- Follow `data/commerce/customer-orders-client.ts`, `data/actions/customer-order-payment.ts`, `data/commerce/printable-receipt.ts`
- Records `orders`, `order_items`, `order_invoices`. SQL 34,73,154–155.
- Tests `tests/customer-orders.spec.ts`, `tests/printable-sales-receipt.spec.mjs`

## Dashboard

Staff by permission — Dashboard scope and quick actions. Assigned-only technician schedule.

- `/admin` → `app/(admin)/admin/(dashboard)/page.tsx` `StaffLandingPage`
- Follow `components/dashboard/DashboardRealtimeRefresh.tsx`, `data/actions/admin-dashboard.ts`
- Records `orders`, `service_appointments`, `branch_inventory`. SQL 47,212.
- Tests `tests/technician-dashboard.spec.mjs`, `tests/admin-access.spec.ts`

## Orders

Order staff — Queue, counter sales and settlement. Detail drawer stays on list.

- `/admin/orders` → `app/(admin)/admin/orders/page.tsx` `AdminOrdersView`
- `/admin/orders/new` → `app/(admin)/admin/orders/new/page.tsx` `WalkInSaleView`
- `/admin/orders/[orderId]/receipt` → `app/(admin)/admin/orders/[orderId]/receipt/page.tsx` `AdminReceiptView`
- Follow `components/admin/commerce/OrderManager.tsx`, `components/admin/commerce/OrderDetailsPanel.tsx`, `components/admin/commerce/OrderOverviewSections.tsx`, `components/admin/commerce/WalkInSaleForm.tsx`, `data/commerce/admin-orders.ts`, `data/commerce/admin-orders-client.ts`, `data/actions/commerce-admin.ts`, `data/actions/commerce-order-completion.ts`, `data/actions/walk-in-sales.ts`
- Records `orders`, `order_items`, `order_payment_transactions`, `order_home_credit_details`. SQL 31–38,146,161–166,198–201,214. Sample calls `cancel_commerce_order`, `confirm_commerce_order`, `complete_commerce_order_with_home_credit`, `complete_commerce_order_with_payment`
- Tests `tests/admin-orders.spec.mjs`, `tests/order-fulfillment.spec.mjs`, `tests/walk-in-sales.spec.mjs`

## Sales documents

Order staff — Partial. Private proof review and document numbers. No certificate print UI.

- `/admin/orders` → `app/(admin)/admin/orders/page.tsx` `AdminOrdersView`
- `/api/admin/order-document` → `app/api/admin/order-document/route.ts`
- `/api/internal/order-document-cleanup` → `app/api/internal/order-document-cleanup/route.ts`
- Follow `components/admin/commerce/CompletedOrderDocuments.tsx`, `components/admin/commerce/OrderPrivateDocuments.tsx`, `data/actions/order-documents.ts`, `data/commerce/admin-order-details.ts`, `data/commerce/order-document-cleanup.ts`
- Records `order_invoices`, `order_certificates`, `order_documents`, `order_document_cleanup`. SQL 27,74,154–155,224–225. Sample calls `staff_historical_order_note`, `list_order_release_subcategories`, `save_order_invoice`, `save_order_certificate_number`
- Tests `tests/legacy-data.spec.mjs`, `tests/order-document-verification.spec.mjs`, `tests/order-document-cleanup.spec.mjs`

## Historical data

Full access — Original documents, sales and service. Missing pairs require review.

- `/admin/legacy-data` → `app/(admin)/admin/legacy-data/page.tsx` `HistoricalData`
- Follow `components/admin/legacy/EntryForm.tsx`, `data/actions/legacy.ts`, `lib/validations/legacy.ts`
- Records `legacy_entries`, `legacy_settings`, `orders`, `service_appointments`. SQL 207–211,221–225. Sample calls `legacy_options`, `legacy_ledger`, `save_legacy_entry`, `legacy_contacts`
- Tests `tests/legacy-data.spec.mjs`

## Catalog and variants

Product staff — Product configuration. Watch wheel metadata.

- `/admin/products` → `app/(admin)/admin/products/page.tsx` `AdminProductsView`
- Follow `components/admin/commerce/ProductCatalogTab.tsx`, `components/admin/commerce/ProductVariantsTab.tsx`, `components/admin/commerce/ProductEditor.tsx`, `components/admin/commerce/VariantEditor.tsx`, `data/commerce/admin-products-client.ts`, `data/actions/commerce-variants-admin.ts`
- Records `products`, `product_variants`, `product_categories`, `product_subcategories`. SQL 9,14,20–21,102.
- Tests `tests/commerce-query-indexes.spec.mjs`

## Inventory

Product managers — Receipt, adjustment, transfer and valuation. Sold imports stay out of availability.

- `/admin/products` → `app/(admin)/admin/products/page.tsx` `AdminProductsView`
- `/admin/inventory` → `app/(admin)/admin/inventory/page.tsx` `AdminInventoryView`
- Follow `components/admin/commerce/ProductStockTab.tsx`, `components/admin/commerce/BranchInventorySection.tsx`, `components/admin/commerce/BranchTransferManager.tsx`, `components/admin/commerce/InventoryReceiptForm.tsx`, `components/admin/commerce/InventoryValuationReport.tsx`, `data/actions/commerce-stock-admin.ts`, `data/actions/inventory-valuation.ts`
- Records `branch_inventory`, `ebike_units`, `inventory_stock_batches`, `branch_transfers`, `inventory_movements`. SQL 14–17,65–69,165,189–190. Sample calls `save_batch_inventory`, `create_inventory_receipt`, `register_ebike_units`, `dispatch_branch_transfer`
- Tests `tests/costed-stock-adjustments.spec.mjs`, `tests/order-stock-workflow.spec.mjs`

## Promotions

Product managers and public buyers — Target and redemption limits. Public signals must omit customer data.

- `/admin/products` → `app/(admin)/admin/products/page.tsx` `AdminProductsView`
- Follow `components/admin/commerce/ProductDiscountsTab.tsx`, `components/admin/commerce/ProductDiscountEditor.tsx`, `components/commerce/useDiscountRealtime.ts`, `data/actions/product-discounts.ts`, `data/commerce/discount-realtime.ts`
- Records `product_discounts`, `product_discount_targets`, `product_discount_redemptions`. SQL 85–91,145,192. Sample calls `preview_product_discount_cart`
- Tests `tests/live-product-discounts.spec.mjs`

## Reviews

Buyer, moderator, public reader — Moderation and rating summaries. Public reads only published rows.

- `/admin/products` → `app/(admin)/admin/products/page.tsx` `AdminProductsView`
- `/orders/[orderId]` → `app/(customer)/orders/[orderId]/page.tsx` `CustomerOrderDetailQuery`
- Follow `components/admin/commerce/ProductReviewsTab.tsx`, `data/actions/product-reviews.ts`, `data/commerce/product-reviews-client.ts`
- Records `product_reviews`. SQL 92–97,143–144,191. Sample calls `admin_product_reviews`, `moderate_product_review`, `published_product_reviews`
- Tests `tests/published-review-profiles.spec.mjs`

## Branch and delivery

Location staff — Branch locations and Cavite routing. Test gateway selection separately.

- `/admin/branches` → `app/(admin)/admin/branches/page.tsx` `AdminBranchesView`
- `/admin/delivery-zones` → `app/(admin)/admin/delivery-zones/page.tsx` `AdminDeliveryZonesView`
- Follow `components/admin/commerce/BranchEditor.tsx`, `components/admin/commerce/BranchLocationMap.tsx`, `components/admin/commerce/DeliveryPricingManager.tsx`, `data/actions/commerce-branches.ts`, `data/actions/delivery-quote.ts`, `data/commerce/delivery-routing.ts`
- Records `branches`, `delivery_gateways`, `delivery_quotes`, `delivery_pricing`. SQL 19,24–26,172–175.
- Tests `tests/checkout-address.spec.mjs`

## Booking

Customer owner — Request, review and cancellation. Ownership required for exchange record.

- `/appointments` → `app/(customer)/appointments/(list)/page.tsx`
- `/appointments/new` → `app/(customer)/appointments/new/page.tsx`
- `/appointments/submitted` → `app/(customer)/appointments/submitted/page.tsx` `ServiceAppointmentStatusBadge`, `CustomerConfirmationCard`, `Button`
- `/appointments/[appointmentId]` → `app/(customer)/appointments/[appointmentId]/page.tsx` `CustomerAppointmentDetailsView`
- `/appointments/[appointmentId]/exchange-record` → `app/(customer)/appointments/[appointmentId]/exchange-record/route.ts`
- Follow `data/appointments/customer-views-client.ts`, `data/actions/service-availability.ts`, `data/actions/service-appointment-cancellations.ts`
- Records `service_appointments`, `service_appointment_cancellation_requests`. SQL 40–46,112,126. Sample calls `customer_service_appointment_slots`, `customer_service_appointment_closures`, `request_service_appointment`
- Tests `tests/appointment-save-availability.spec.mjs`, `tests/service-warranty.spec.mjs`, `tests/service-warranty.spec.ts`

## Workshop

Appointment staff — Queue, scheduling and release. No direct technician completion.

- `/admin/appointments` → `app/(admin)/admin/appointments/page.tsx` `AdminAppointmentsView`
- `/admin/settings/branch-schedule` → `app/(admin)/admin/settings/branch-schedule/page.tsx` `BranchScheduleSettings`
- Follow `components/admin/appointments/StaffServiceAppointments.tsx`, `components/admin/appointments/StaffAppointmentManageForm.tsx`, `components/admin/appointments/StaffAppointmentReleaseForm.tsx`, `components/admin/appointments/WeeklyServiceSchedule.tsx`, `components/admin/appointments/useAppointmentQueueUrl.ts`, `data/appointments/client.ts`, `data/appointments/update-schedule.ts`, `data/actions/service-appointments.ts`
- Records `service_appointments`, `branch_service_hours`, `service_appointment_closures`. SQL 193,197,201–202,220. Sample calls `request_service_appointment`, `service_appointment_branch_options`, `service_appointment_technician_options`, `customer_service_appointment_slots`
- Tests `tests/admin-appointment-queue.spec.ts`, `tests/weekly-service-schedule.spec.mjs`, `tests/appointment-work-and-release.spec.mjs`

## On-call tasks

Assigned technician — Cross-branch assigned work and missed visits. Check Manila day boundary.

- `/admin/my-tasks` → `app/(admin)/admin/my-tasks/page.tsx` `AdminMyTasksView`
- Follow `components/admin/appointments/TechnicianMyTasks.tsx`, `components/admin/appointments/TechnicianTaskCard.tsx`, `components/admin/appointments/AssignedServiceAppointmentWorkActions.tsx`, `data/appointments/task-warranty.ts`
- Records `service_appointments`, `service_warranty_cases`. SQL 202,212,218–220.
- Tests `tests/on-call-technicians.spec.mjs`, `tests/technician-task-order.spec.mjs`

## Coverage

Assigned workers and authorized managers — Review and assess each coverage. History permission differs from decision authority.

- `/admin/appointments` → `app/(admin)/admin/appointments/page.tsx` `AdminAppointmentsView`
- `/admin/orders` → `app/(admin)/admin/orders/page.tsx` `AdminOrdersView`
- `/admin/my-tasks` → `app/(admin)/admin/my-tasks/page.tsx` `AdminMyTasksView`
- Follow `components/admin/appointments/StaffWarrantyPanel.tsx`, `components/admin/appointments/WarrantyUnitPanel.tsx`, `components/admin/appointments/WarrantyAssessmentFields.tsx`, `components/admin/appointments/WarrantyManagement.tsx`, `data/actions/service-warranty.ts`, `data/appointments/warranty-coverage.ts`
- Records `ebike_warranty_handovers`, `service_warranty_cases`, `warranty_events`. SQL 121–123,214–219,223. Sample calls `warranty_snapshot`, `decide_warranty`, `order_warranty_units`, `assess_warranty`
- Tests `tests/service-warranty.spec.mjs`, `tests/service-warranty.spec.ts`, `tests/warranty-release.spec.ts`

## Exchange and returns

Workshop plus inventory — Replacement reservation and disposition. Never count returned bikes as sellable.

- `/admin/appointments` → `app/(admin)/admin/appointments/page.tsx` `AdminAppointmentsView`
- `/admin/products` → `app/(admin)/admin/products/page.tsx` `AdminProductsView`
- Follow `components/admin/appointments/StaffWarrantyExchange.tsx`, `components/admin/commerce/WarrantyReturnsTab.tsx`, `data/actions/warranty-exchange.ts`, `data/actions/warranty-returns.ts`
- Records `service_warranty_exchanges`, `warranty_return_updates`. SQL 124–132,215. Sample calls `service_warranty_exchange_details`, `service_warranty_replacement_options`, `manage_service_warranty_exchange`, `list_warranty_returns`
- Tests `tests/service-warranty.spec.mjs`, `tests/service-warranty.spec.ts`

## CRM

CRM staff — Customer history and next contact. Preserve branch and creator scope.

- `/admin/crm` → `app/(admin)/admin/crm/page.tsx` `CrmDirectoryView`
- `/admin/crm/[customerId]` → `app/(admin)/admin/crm/[customerId]/page.tsx` `CrmCustomerView`
- `/admin/crm/follow-ups` → `app/(admin)/admin/crm/follow-ups/page.tsx` `CrmFollowUpsView`
- `/api/admin/crm/follow-ups` → `app/api/admin/crm/follow-ups/route.ts`
- Follow `data/actions/crm.ts`, `data/crm/client.ts`
- Records `crm_customer_notes`, `crm_follow_ups`. SQL 118–120,179–181.
- Tests `tests/customer-crm.spec.mjs`

## Chats

Guest, customer, support — Conversation ownership, guest recovery, staff inbox and Messenger. Requires remote configuration.

- `/chat` → `app/(storefront)/chat/page.tsx` `CustomerSupportChat`
- `/admin/chats` → `app/(admin)/admin/chats/page.tsx` `AdminChatsView`
- `/api/webhooks/messenger` → `app/api/webhooks/messenger/route.ts`
- `/api/support-chat/messenger-image` → `app/api/support-chat/messenger-image/route.ts`
- Follow `components/support-chat/ChatConversation.tsx`, `data/actions/support-chat.ts`, `data/actions/support-chat-recovery.ts`, `data/support-chat/staff-inbox-realtime.ts`
- Records `support_chat_threads`, `support_chat_messages`, `support_chat_thread_reads`. SQL 77–84,137–138,157–160,213. Sample calls `support_chat_start_guest`, `support_chat_guest_messages`, `support_chat_send_message`, `support_chat_delete_message`
- Tests `tests/messenger-chat.spec.mjs`, `tests/support-chat-validation.spec.mjs`

## Release gallery

Order staff and approvers — Publication approval separate from workshop release.

- `/admin/customer-releases` → `app/(admin)/admin/customer-releases/page.tsx` `AdminReleaseGalleryView`
- Follow `data/actions/customer-releases.ts`, `data/commerce/customer-releases.ts`
- Records `customer_releases`. SQL 142,148. Sample calls `linked_customer_release_orders`
- Tests `tests/customer-release-gallery.spec.mjs`

## Alerts

Account owner and staff — In-app and email events. Verify actual delivery separately.

- `/notifications` → `app/(customer)/notifications/page.tsx` `EmptyState`
- `/admin/notifications` → `app/(admin)/admin/notifications/page.tsx` `AdminNotificationsView`
- Follow `components/admin/notifications/AdminNotificationBell.tsx`, `data/actions/admin-notifications.ts`, `data/email/order-status-email.ts`, `data/email/appointment-status-email.ts`
- Records `notifications`. SQL 71–72,115–116,152–153. Sample calls `appointment_status_email_details`, `order_status_email_details`
- Tests `tests/order-status-email.spec.mjs`, `tests/appointment-status-email.spec.mjs`

## Reporting

Order readers and managers — Ledger, print and export. Incomplete costs constrain profit.

- `/admin/reports` → `app/(admin)/admin/reports/page.tsx` `AdminReportsView`
- Follow `components/admin/reports/ReportFilters.tsx`, `components/admin/reports/ReportLedger.tsx`, `data/actions/order-sales-report.ts`, `data/actions/order-item-costs.ts`
- Records `orders`, `order_items`, `order_payment_transactions`, `order_item_cost_allocations`. SQL 55–69,203–206. Sample calls `get_completed_order_item_costs`, `record_missing_order_item_costs`, `admin_order_sales_report_options`, `admin_order_sales_report`
- Tests `tests/sales-report-status.spec.mjs`, `tests/order-item-costs.spec.mjs`

## Administration

Authorized administrators — Access, audit, branding and integrations. Full-access actions require additional checks.

- `/admin/users` → `app/(admin)/admin/users/page.tsx` `AdminUsersView`
- `/admin/roles` → `app/(admin)/admin/roles/page.tsx` `AdminRolesView`
- `/admin/roles/new` → `app/(admin)/admin/roles/new/page.tsx` `AdminPageHeader`, `NewRoleContent`
- `/admin/roles/[id]` → `app/(admin)/admin/roles/[id]/page.tsx` `RoleDetailContent`
- `/admin/audit-logs` → `app/(admin)/admin/audit-logs/page.tsx` `AdminAuditLogsView`
- `/admin/audit-logs/[id]` → `app/(admin)/admin/audit-logs/[id]/page.tsx` `AuditLogDetailContent`
- `/admin/settings` → `app/(admin)/admin/settings/page.tsx` `AdminSettingsView`
- Follow `data/actions/users.ts`, `data/actions/roles.ts`, `data/actions/admin-audit-logs.ts`, `data/actions/system-settings.ts`, `data/actions/messenger-settings.ts`
- Records `users`, `roles`, `permissions`, `role_permissions`, `audit_logs`, `business_settings`. SQL 1–8,28–30,182,212–213. Sample calls `messenger_integration_is_enabled`, `create_role`, `assign_user_role`, `assign_user_branch`
- Tests `tests/admin-rbac.spec.mjs`, `tests/admin-access.spec.ts`
