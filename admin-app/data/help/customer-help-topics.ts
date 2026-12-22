export type HelpGuide = {
  title: string;
  keywords: string;
  steps: readonly string[];
};

export type HelpTopic = {
  id: string;
  label: string;
  guides: readonly HelpGuide[];
};

export const customerHelpTopics = [
  {
    id: 'cart',
    label: 'Browsing, Branches & Cart Limits',
    guides: [
      {
        title: 'How do I add a product to my cart?',
        keywords: 'shop search filters variant color model stock',
        steps: [
          'Open Shop and select a product. Choose a Store branch, then choose an available Variant.',
          'Choose Add to Cart. Open the shopping cart to review your items or use the Increase quantity and Decrease quantity controls to change quantities.',
          'If you see Maximum available quantity in cart, the branch has no more of that variant to add.',
          'Each order comes from one branch. If you switch branches, choose Keep current cart to keep your items or Replace cart to start over with the new item.',
        ],
      },
    ],
  },
  {
    id: 'checkout',
    label: 'Checkout, Delivery & Home Credit',
    guides: [
      {
        title: 'How do I choose pickup or delivery?',
        keywords: 'shipping address fee branch fulfillment cash',
        steps: [
          'Open your cart and click Continue to checkout. Sign in if prompted.',
          'Choose Pick up at store and check the Pickup branch. For Delivery, enter your address, confirm the location on the map and check the delivery fee.',
          'Choose an available payment method. For online delivery payments, pay the full amount.',
          'Review the checkout policies, give the required consent, and click Place order when the required details are complete.',
        ],
      },
      {
        title: 'Can I pay a reservation fee instead of the full price?',
        keywords: 'pickup deposit online cash card remaining balance',
        steps: [
          'For eligible e-bike pickups, select an online payment method. Under Amount to pay online, choose Pay reservation fee or Pay in full.',
          'If you pay only the reservation fee, settle the remaining balance at the store. Cash is unavailable at checkout for pickups with a reservation fee.',
          'If you select a store card option, pay at the pickup branch using its card terminal.',
        ],
      },
      {
        title: 'How does Home Credit work?',
        keywords: 'installment financing downpayment pickup',
        steps: [
          'For an e-bike order, choose Pick up at store and select Home Credit (store pickup) under Payment method.',
          'Complete the application and pay any downpayment in person at your pickup branch.',
        ],
      },
    ],
  },
  {
    id: 'verification',
    label: 'SMS Verification & Valid IDs',
    guides: [
      {
        title: 'How do I verify my phone number?',
        keywords: 'sms otp text message mobile resend cooldown',
        steps: [
          'Enter your Philippine mobile number under Contact number and choose Verify if prompted. Check the number and select Send Code.',
          'Enter the six-digit code and select Verify Code. If it does not arrive, wait for the countdown and choose Resend code.',
          'When SMS verification is turned off, staff verify your number before they confirm your order.',
        ],
      },
      {
        title: 'When do I need to upload a valid ID?',
        keywords: 'identification documents e-bike file photo selfie camera',
        steps: [
          'For an e-bike order, open Valid ID document(s) at checkout. Add at least one and up to five clear ID images.',
          'Use JPG, PNG or WebP images up to 5 MB each. Make sure the name and portrait are clear.',
          'Choose Start selfie camera and allow camera access. Position your face inside the oval and capture a live selfie. Staff review the images before confirming the order.',
        ],
      },
    ],
  },
  {
    id: 'orders',
    label: 'Payments & Receipts',
    guides: [
      {
        title: 'How do I submit payment proof?',
        keywords: 'online payment qr reference replace proof one hour gcash',
        steps: [
          'After you place an order that requires online payment, follow the instructions on the payment page. You can return to it through Complete payment in Orders.',
          'Pay the exact amount shown. Upload a JPG, PNG, or WebP image up to 5 MB and add a Payment reference (optional) if you have one.',
          'Choose Upload proof within one hour of placing the order. Check the countdown on the payment page. If your proof is rejected, follow the instructions and choose Replace proof when available.',
        ],
      },
      {
        title: 'Where are my orders and receipts?',
        keywords: 'order history tracking status invoice print older orders',
        steps: [
          'Sign in and open Orders. Choose View details to check an order or Load older orders to see more of your history.',
          'Awaiting payment means proof is still due. Awaiting confirmation means staff still need to confirm your order. Other badges include Confirmed, Completed, Cancelled, and Expired.',
          'On a completed order, choose View / Print Receipt.',
        ],
      },
      {
        title: 'What if I need to cancel an order?',
        keywords: 'order cancellation refund deposit reservation downpayment',
        steps: [
          'Sign in and open Orders. Check View details for the order number and current status. Contact the store through Chat with us to ask about cancellation.',
          'If the order is cancelled after you paid a reservation fee or downpayment, contact the assigned branch or store directly about your refund.',
        ],
      },
    ],
  },
  {
    id: 'appointments',
    label: 'Service Appointments & Cancellations',
    guides: [
      {
        title: 'How do I book a service appointment?',
        keywords: 'repair maintenance technician slots service hours closures',
        steps: [
          'Sign in, open Appointments and choose Book service. Select a Service branch and Service type, then choose Branch visit or Home service.',
          'Choose a date and time. The available slots reflect branch hours and closures. For Home service, enter the requested address.',
          'Enter your Contact number, Product / E-bike name, and Serial number if you have it. If you see Use a purchased or previously serviced bike, select your bike to fill in its details.',
          'Describe the issue under What needs attention? and choose Send appointment request. Staff will confirm the schedule and any home-service availability or travel charge.',
        ],
      },
      {
        title: 'What if my bike might qualify for warranty service?',
        keywords: 'warranty assessment inspection coverage repair replacement handover deadline 7 days 3 months',
        steps: [
          'Use Book service and choose the service type that matches your issue. Describe what happened and have your receipt or warranty card and bike serial ready for the branch visit or home service.',
          'When staff complete your order at handover, the reporting window starts automatically for each e-bike. Replacement and battery coverage lasts 7 days for two wheels or 3 calendar months for three or four wheels. Maintenance lasts 2 calendar years from the same handover. It does not guarantee free parts, batteries or a new bike. Staff can still review your case after that window.',
          'See both dates in Order details. A denied claim does not cancel your warranty. Revocation affects only the indicated coverage. Contact your branch to request a review. Reinstatement keeps the original dates.',
          'Staff assess the bike during service and explain whether they can offer a covered repair, replacement, or paid repair. Open your appointment details to see the Warranty assessment when staff have recorded it.',
        ],
      },
      {
        title: 'Where do I get my warranty exchange record?',
        keywords: 'replacement approved reserved stock handover returned bike original serial printable receipt',
        steps: [
          'Replacement approved means staff agreed to a replacement. Staff will arrange the exchange once an eligible unit is available.',
          'After you receive the replacement and staff record the handover, open Appointments, select the appointment, and choose Download exchange record. It lists both serial numbers and references your original order.',
          'Keep the exchange record with your original sales receipt. Ask staff which warranty terms apply to the replacement.',
        ],
      },
      {
        title: 'What does No-show mean?',
        keywords: 'missed appointment book again',
        steps: [
          'Staff recorded that you did not attend a confirmed visit and service never started. This does not change your warranty or add a fee.',
          'Open Appointments, select No-show and choose Book another appointment to request a new visit.',
        ],
      },
      {
        title: 'How do I request an appointment cancellation?',
        keywords: 'cancel booking appointment subject reason',
        steps: [
          'In Appointments, find the eligible appointment and look for Request cancellation.',
          'Enter a subject and reason, then click Send cancellation request. The appointment stays active until staff approve the request.',
        ],
      },
    ],
  },
  {
    id: 'chat',
    label: 'Support Chat & Guest Recovery',
    guides: [
      {
        title: 'How do I start or recover a support chat?',
        keywords: 'live help contact message email verification guest browser',
        steps: [
          'Choose Chat with us under Need more help? to open support chat. If you are signed in, use your account conversation.',
          'As a guest, enter your name, choose Email or Phone, and click Start chat.',
          'For Email, enter the six-digit Recovery code and choose Verify and continue. Use the same email to recover the conversation on another device. The code expires after ten minutes.',
          'For Phone, return to Chat with us in the same browser. Phone guest chats stay in the browser where they were started.',
        ],
      },
    ],
  },
] as const satisfies readonly HelpTopic[];
