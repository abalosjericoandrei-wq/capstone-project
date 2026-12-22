import { hasPermission, PERMISSIONS as P, type PermissionKey } from '@/lib/permissions';
import type { UserProfile } from '@/types/database';
import type { HelpGuide, HelpTopic } from './customer-help-topics';

// Called by the server page. Only permitted instructions go into the client props.
export function getAdminHelpTopics(profile: Pick<UserProfile, 'permissions' | 'is_full_access' | 'branch_id'>): HelpTopic[] {
  const full = profile.is_full_access;
  const can = (...keys: PermissionKey[]) => full || keys.every(key => hasPermission(profile, key));
  const branch = full || Boolean(profile.branch_id);
  const orders = branch && can(P.ordersRead);
  const sales = orders && can(P.ordersManage);
  const appointments = branch && can(P.serviceAppointmentsRead);
  const schedule = appointments && can(P.serviceAppointmentsManage);
  const work = can(P.serviceAppointmentsRead, P.serviceAppointmentsWork);
  const products = can(P.productsRead);
  const catalog = products && can(P.productsManage);
  const stock = branch && catalog;
  const topics: HelpTopic[] = [];

  function group(id: string, label: string, entries: (HelpGuide | false)[]) {
    const guides = entries.filter((entry): entry is HelpGuide => entry !== false);
    if (guides.length) topics.push({ id, label, guides });
  }

  group('orders', 'Orders & sales', [
    full && {
      title: 'Record and correct historical purchases',
      keywords: 'legacy historical receipt invoice motor serial warranty',
      steps: [
        'In Historical data, enter the original receipt exactly, including leading zeros. Leave the receipt checkbox selected to populate the completed order invoice. Clear it for a non-receipt reference.',
        'Under Sales documents, enter the original Certificate of Ownership number for a completed e-bike sale. Leave it blank if unknown. Never use an invoice or order number as a substitute.',
        'Choose each variant and quantity. Pair the serial and motor for each bike separately. Leave unknowns blank. Only enter a handover date supported by the original documents.',
        'Coverage requires both identifiers, the original handover and the product wheel category. Review the completed order under Warranty information. Historical sales never adjust live stock.',
        'To fill gaps, open the original entry, choose Edit details and verify the document before saving. Check each old identifier individually. Verified pairs and handovers are locked. Escalate conflicting records for review.',
      ],
    },
    orders && {
      title: 'Find an order and print a receipt',
      keywords: 'search customer phone status payment history',
      steps: [
        'Open Orders. Select a status or All, search by order number or phone, and narrow the results by branch or date.',
        'Choose View details in the table to check the items, payment and fulfillment. For a completed sale, choose Print Receipt.',
      ],
    },
    sales && {
      title: 'Manage sales documents',
      keywords: 'certificate ownership receipt invoice correction',
      steps: [
        'Open a completed order and find Sales documents. Save the receipt invoice and ownership certificate numbers separately. Preserve leading zeros.',
        'One certificate covers the order. Verify each bike’s model, serial and motor number before saving. Resolve missing identifiers first.',
        'To correct a number, check the original and save the corrected field. A certificate correction invalidates any previous PDF. Only receipt printing is available here.',
      ],
    },
    sales && {
      title: 'Review and confirm an online order',
      keywords: 'verify identity payment proof selfie phone document cancel',
      steps: [
        'In Orders, open Pending and choose View details. Check the required ID and payment proof for orders awaiting confirmation. Use the selfie for comparison.',
        'If manual verification is pending, confirm the number by call or SMS before choosing Mark as verified.',
        'Assign the physical e-bike units and check the serial and motor numbers. When all required checks pass, choose Confirm and reserve stock.',
        'For an eligible cancellation, choose Cancel order and confirm the cancellation.',
      ],
    },
    sales && {
      title: 'Complete a pickup or delivery',
      keywords: 'release payment deposit settlement home credit financing warranty',
      steps: [
        'In Confirmed, open View details. Choose Mark Ready for Pickup or Mark Out for Delivery as appropriate. For an immediate counter handover, use Release & Complete Now.',
        'For a staged order, open For Pickup / Delivery. Choose Complete Release & Settle Sale or Enter Home Credit & Release Unit for financing.',
        'Verify the amount collected or enter the financing details. For each e-bike, check the serial and wheel count. Confirm the release only when the customer receives the goods.',
      ],
    },
    sales && {
      title: 'Record a walk-in or Home Credit sale',
      keywords: 'counter cash installment down payment',
      steps: [
        'In Orders, choose Create walk-in sale. Check the branch, enter customer details and add the products.',
        'Select the payment method. Enter the cash tendered, online payment reference or Home Credit details as prompted.',
        'Check the cart and totals before choosing Complete sale. If the result is uncertain, check Orders before retrying.',
      ],
    },
    orders && {
      title: 'Review customer release photos',
      keywords: 'gallery handover',
      steps: [
        'Open Customer releases and locate the customer or sale in your accessible branches.',
        'Check the release photo and order details. The gallery is separate from payment and order completion.',
      ],
    },
    full && {
      title: 'Publish a customer release photo',
      keywords: 'gallery approval',
      steps: ['In Customer releases, review the photo and customer consent before publishing.', 'For a new approved photo, select Approve & Publish Immediately before uploading.'],
    },
    orders && {
      title: 'Filter and export a sales report',
      keywords: 'csv ledger print profit',
      steps: ['Open Sales report and expand Filters. Choose a date range, branch and sales agent.', 'Check the ledger and use the download or print button. Narrow the date range if the export is incomplete.'],
    },
    sales && {
      title: 'Enter a missing sale-time cost',
      keywords: 'gross profit incomplete cost data',
      steps: ['In Sales report, find a completed order with incomplete cost data in the ledger and choose Enter cost.', 'Enter the historical unit costs for missing lines, check the totals and choose Save cost. Refunds can still prevent a profit calculation.'],
    },
  ]);

  group('chats', 'Customer chats', [
    can(P.supportChatManage) && {
      title: 'Reply to a customer chat',
      keywords: 'support inbox message resolved reopen',
      steps: ['Open Customer chats and find the conversation using the status filters.', 'Type a reply and choose Send message. Use Resolve chat when finished or Reopen chat if more help is needed.'],
    },
  ]);

  group('appointments', 'Service appointments', [
    appointments && {
      title: 'Find a service appointment',
      keywords: 'calendar schedule customer bike',
      steps: ['Open Service appointments. Filter the table by status or search by reference, customer, phone or bike.', 'Open the appointment details to check the branch, scheduled time and technician. Use Schedule for a weekly view.'],
    },
    (appointments || work) && {
      title: 'Handle a missed appointment',
      keywords: 'missed late visit attendance no-show cancelled',
      steps: [
        'After the scheduled day ends in Manila, an unstarted confirmed visit shows Missed appointment. Past requested date means the visit was never confirmed.',
        ...(work ? ['If the customer arrives late, open the assigned task and choose Start service when work begins.'] : []),
        ...(schedule ? ['Use the Missed filter. Open the booking, choose Reschedule, select an available slot and save. Review pending cancellations first.'] : []),
        'Cancelled means a booking was called off. No-show means the customer never arrived for a confirmed visit and service never started.',
        ...(schedule || (work && can(P.serviceAppointmentsNoShow)) ? ['Only after verifying non-attendance, open details, choose Mark as no-show and confirm. This closes the visit without billing.'] : []),
      ],
    },
    schedule && {
      title: 'Schedule an appointment or review a cancellation',
      keywords: 'request assign technician slot booking',
      steps: [
        'Open a pending appointment in the details drawer. Check the branch, choose a date and time, assign an available technician and choose Confirm & Assign Technician.',
        'To reschedule, check the new slot and choose Save new schedule. For a cancellation request, review the reason before choosing Approve cancellation or Reject request.',
        'To book directly, choose Create Appointment and complete the customer, service and scheduling fields. Choose Create confirmed appointment.',
      ],
    },
    schedule && {
      title: 'Add a branch closure',
      keywords: 'settings weekly hours holiday blocked time',
      steps: ['Follow Branch hours & closures from Service appointments and select the branch. Check Weekly hours for recurring availability.', 'Reschedule overlapping bookings before using Add closure to block the start and end times.'],
    },
    work && {
      title: 'Work through an assigned technician task',
      keywords: 'my tasks on-call repair branch visit home service no show',
      steps: [
        'Find your assigned appointment in My tasks or Service appointments. Check the branch and time. Choose Start service when work begins.',
        'Inspect the bike. If prompted, choose Inspect & record decision and save the warranty decision before finishing.',
        'Enter the work summary. Choose Mark ready for pickup for a branch visit or Finish repair for home service. Both move to Ready for Pickup for staff settlement and handover.',
      ],
    },
    schedule && {
      title: 'Settle a service and confirm handover',
      keywords: 'fees ready for pickup home service payment release completed',
      steps: ['In Service appointments, open Ready for Pickup and review the work summary and warranty decision.', 'Choose the settlement outcome and enter the applicable charges. Confirm the physical handover before selecting Record Payment & Release Unit or Record Settlement & Confirm Handover for home service.'],
    },
  ]);

  group('warranty', 'Warranty & returns', [
    sales && {
      title: 'Automatic e-bike warranty activation',
      keywords: 'completed order wheel count serial deadline',
      steps: [
        'Before release, check each assigned serial, motor number and product wheel subcategory. Correct any missing information first.',
        'Complete the order only when the customer receives it. Completion automatically records each original handover and starts coverage.',
        'Replacement and battery coverage lasts 7 days for two wheels or 3 calendar months for three or four wheels. Maintenance lasts 2 calendar years. Both start at original handover. Coverage does not automatically include parts.',
        ...(schedule ? ['For an offline historical customer, use Verify purchased bike on a staff-created appointment. Check ownership, the receipt and the physical serial before confirming. Never match on contact details alone.'] : []),
        'Check Warranty information in the completed order for reporting deadlines. Refer missing historical records to an administrator.',
      ],
    },
    (sales || schedule || work) && can(P.warrantyHistory) && {
      title: 'Warranty history and decisions',
      keywords: 'claim denial revocation reinstatement',
      steps: [
        'Open Warranty history for the unit. Check each coverage separately. A paid repair or denied claim affects only this request.',
        ...(can(P.warrantyRecommend) ? ['For a documented policy violation, select the affected warranty during assessment, record findings and evidence references, and recommend revocation. Coverage continues pending review.'] : []),
        ...(can(P.warrantyReview) ? ['Review another staff member’s recommendation under Manage warranty. Explain rejection or, with revocation permission, confirm the violation and revoke only the selected coverage.'] : []),
        ...(can(P.warrantyReinstate) ? ['To correct a revocation, select it, explain why and confirm reinstatement. The original expiration date still applies.'] : []),
      ],
    },
    schedule && {
      title: 'Verify a purchased bike',
      keywords: 'link different serial original purchase',
      steps: ['Check Warranty information in the appointment drawer. Compare the matched unit and original order with the bike.', 'Use Verify purchased bike for an unmatched unit or Link different serial to correct a match. Enter the original serial number and save.'],
    },
    (schedule || work) && {
      title: 'Review warranty coverage during service',
      keywords: 'inspection decision covered repair paid repair replacement',
      steps: [
        'Check the request date against the applicable deadline. Maintenance runs for 2 years even if the replacement and battery window has closed. Inspect the bike before deciding.',
        'During In Progress or Ready for Pickup, choose Record decision or Edit decision. Save before marking work ready for pickup.',
        'Choose No issues found after a clear inspection. You can save without typing notes. Use Covered maintenance for eligible maintenance only. Neither changes the warranty dates.',
        'For extra issues, charges or exceptions, document findings and explain them to the customer. Enter proposed charges and attach evidence references for exceptions.',
        'For covered repair or replacement, document findings, applicable coverage and a customer explanation. Include evidence when applicable. Replacement requires replacement and battery coverage.',
        'For paid repair, explain why coverage does not apply and quote the charge. For further review, explain what remains unresolved. Both require findings and a customer explanation.',
        ...(can(P.warrantyRecommend) ? ['To recommend revocation, select affected coverage and provide detailed findings, a policy violation reason, evidence and a customer explanation. Separate approval is required.'] : []),
      ],
    },
    schedule && can(P.productsManage) && {
      title: 'Receive the original bike and hand over a replacement',
      keywords: 'exchange stock serial reservation',
      steps: [
        'After replacement approval, open Warranty exchange. Verify the original serial and enter Returned condition. Choose Receive original unit only when it is returned. Keep it outside sellable stock.',
        'Choose an available serial of the same variant at the appointment branch and select Reserve replacement. If none is available, keep the return on record. Use Release reservation to free a reserved unit before handover.',
        'After delivery, enter the actual replacement handover date and confirm Complete handover. The exchange records both serials and retains the original warranty dates. Customers can choose Download exchange record in their appointment details.',
      ],
    },
    stock && {
      title: 'Track a returned bike in Non-sellable stocks',
      keywords: 'damaged defective quarantine disposition supplier repair write off',
      steps: ['In Products & stock, choose Non-sellable stocks. Search by serial and filter by branch or status. Choose View details to check the linked appointment reference.', 'Choose Update return, set the reason and disposition, add an optional staff note and choose Save return update. The unit stays outside sellable stock.'],
    },
  ]);

  group('products', 'Products & stock', [
    products && {
      title: 'Find a product or variant',
      keywords: 'catalog SKU category',
      steps: ['Use the Product Catalog search and category filter. The table lists the slug, subcategory, variant count and status.', 'Open Variants to check the SKU, selling price and availability status.'],
    },
    catalog && {
      title: 'Manage catalog categories, products, and variants',
      keywords: 'create edit SKU price image',
      steps: ['In Product Catalog, use Manage main categories or Manage subcategories. Choose Create product or select Edit in the product row to open the drawer.', 'In Variants, choose Add variant, select the product and enter its SKU and pricing. Use Edit variant to change an existing option.'],
    },
    catalog && {
      title: 'Set up a product discount',
      keywords: 'coupon code automatic redemption',
      steps: ['In Discounts, search by name or coupon code and check the status and redemption count.', 'Choose Add discount or Edit. Check the value, eligible products, dates and any coupon restrictions before saving.'],
    },
    products && can(P.productReviewsModerate) && {
      title: 'Moderate product reviews',
      keywords: 'published rejected',
      steps: ['Open Reviews and select Moderation. Read the rating and customer comment.', 'Publish or reject the review. Check Published or Rejected to review earlier decisions.'],
    },
    stock && {
      title: 'Receive or transfer stock',
      keywords: 'inventory serial motor number supplier branch receipt',
      steps: [
        'In Products & stock, open Stocks and select Branch inventory. Choose Receive Stock, check the branch and enter receipt details, quantities and supplier unit prices.',
        'Include serial and motor numbers for new e-bike units, then choose Record receipt.',
        'To move stock, choose Transfer in the source row, enter the destination and quantities or serials, then choose Dispatch transfer. At the destination, open Branch transfers and confirm receipt when the stock arrives.',
        'Use Inventory valuation to review stock value.',
      ],
    },
  ]);

  group('admin', 'Administration', [
    branch && can(P.branchesRead, P.branchesManage) && {
      title: 'Manage branch locations',
      keywords: 'map address',
      steps: [full ? 'Open Branches and choose Add branch or edit an existing location.' : 'Open Branches and edit your assigned location.', 'Check the address and map preview in the drawer before saving.'],
    },
    can(P.deliveryZonesRead, P.deliveryZonesManage) && {
      title: 'Update delivery rates and gateways',
      keywords: 'shipping fee Cavite coordinates',
      steps: ['In Delivery zones, check the fees for each product type and choose Save delivery rates after editing.', 'Use Add gateway or Edit to set the coordinates. Verify a non-expressway crossing before activating a gateway.'],
    },
    can(P.rolesRead, P.rolesManage) && {
      title: 'Manage roles and permissions',
      keywords: 'RBAC access',
      steps: ['In Roles, choose New role, enter the role information and select permissions. Choose Create role.', 'Use Edit for an existing role. Review the affected users before choosing Save changes. System roles have restrictions.'],
    },
    can(P.usersRead, P.usersManage) && {
      title: 'Assign user access',
      keywords: 'role branch staff',
      steps: ['Open Users and find the account. Check its current role before changing access.', 'Assign a branch where required. On-call technicians work across branches on assigned appointments.'],
    },
    can(P.auditLogsRead) && {
      title: 'Review audit logs',
      keywords: 'security history',
      steps: ['Open Audit Logs and filter the entries.', 'Open a matching entry to review the recorded changes.',
        ...(full ? ['Delete selected removes only the checked entries. Clear all logs removes the entire log. Check the scope before confirming.'] : []),
      ],
    },
    full && {
      title: 'Change the checkout phone verification setting',
      keywords: 'sms otp settings',
      steps: ['In Settings, choose Checkout and find Phone verification.', 'Set Require phone verification at checkout, then choose Save checkout setting. If disabled, staff verify the number before confirming online orders.'],
    },
  ]);
  return topics;
}
