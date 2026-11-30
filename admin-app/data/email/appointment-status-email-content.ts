import { escapeEmailHtml } from './brevo-email.mjs';

export type AppointmentEmailEvent = 'confirmed' | 'rescheduled' | 'approved' | 'rejected' | 'cancelled' | 'completed';

export type AppointmentEmailDetails = {
  email: string;
  appointment_id: string;
  appointment_number: string;
  customer_name: string;
  branch_name: string;
  scheduled_at: string | null;
  service_type: string;
  service_mode: string;
  bike_make: string;
  bike_model: string;
  bike_serial_number: string | null;
  branch_address?: string | null;
  cancellation_reason?: string | null;
  final_total_minor?: number | null;
  response_note?: string | null;
};

const headings = {
  confirmed: 'Service appointment confirmed',
  rescheduled: 'Service appointment rescheduled',
  approved: 'Appointment cancellation approved',
  rejected: 'Appointment cancellation rejected',
  cancelled: 'Service appointment cancelled',
  completed: 'Service appointment completed',
};

const dateFormat = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'long', timeZone: 'Asia/Manila',
});
const timeFormat = new Intl.DateTimeFormat('en-PH', {
  hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Manila',
});

function appointmentMessage(event: AppointmentEmailEvent, details: AppointmentEmailDetails, bikeName: string) {
  const branch = 'Branch: ' + [details.branch_name, details.branch_address].filter(Boolean).join(', ');
  const reason = details.cancellation_reason?.trim();
  if (event === 'cancelled' || event === 'approved') {
    return [event === 'approved'
      ? 'Your request was approved. Your appointment has been cancelled.'
      : 'Your appointment has been cancelled.',
      branch, ...(reason ? ['Cancellation reason: ' + reason] : [])];
  }
  if (event === 'rejected') {
    const note = details.response_note?.trim();
    return [
      'Your request was rejected. Please keep your appointment as scheduled and check the appointment details for its latest status.',
      ...(note ? ['Staff response: ' + note] : []),
    ];
  }

  const service = details.service_type.charAt(0).toUpperCase() + details.service_type.slice(1);
  if (event === 'completed') {
    const total = details.final_total_minor == null ? null : new Intl.NumberFormat('en-PH', {
      style: 'currency', currency: 'PHP',
    }).format(details.final_total_minor / 100);
    return [branch, 'Service: ' + service, 'Product / E-bike: ' + bikeName,
      ...(total ? ['Final total: ' + total] : [])];
  }
  const start = new Date(details.scheduled_at ?? '');
  const end = new Date(start.getTime() + 30 * 60_000);
  return [
    branch,
    'Scheduled slot: ' + dateFormat.format(start) + ', ' +
      timeFormat.format(start) + ' to ' + timeFormat.format(end) + ' (Philippine time)',
    'Service: ' + service + ' (' + (details.service_mode === 'home_service' ? 'Home service' : 'Branch visit') + ')',
    'Product / E-bike: ' + bikeName,
    ...(details.bike_serial_number ? ['Serial number: ' + details.bike_serial_number] : []),
  ];
}

export function buildAppointmentStatusEmail(
  event: AppointmentEmailEvent,
  details: AppointmentEmailDetails,
  bikeName: string,
  sender: string,
  siteOrigin: string,
) {
  const heading = headings[event];
  const rebook = event === 'cancelled' || event === 'approved';
  const linkLabel = rebook ? 'View appointments to rebook' : 'View appointment details';
  const path = rebook ? '/appointments' : '/appointments/' + encodeURIComponent(details.appointment_id);
  const href = new URL(path, siteOrigin).href;
  const lines = [
    'Hi ' + (details.customer_name.trim() || 'Valued Customer') + ',',
    'Appointment ' + details.appointment_number,
    ...appointmentMessage(event, details, bikeName),
  ];
  return {
    sender: { email: sender, name: 'NJET' },
    to: [{ email: details.email }],
    subject: heading + ' - ' + details.appointment_number,
    textContent: [heading, ...lines, linkLabel + ': ' + href].join('\n\n'),
    htmlContent: [
      '<div style="max-width:520px;margin:auto;padding:20px;font:16px/1.6 Arial,sans-serif;color:#17242c">',
      '<h1 style="font-size:26px;color:#07634e">' + heading + '</h1>',
      ...lines.map((line) => '<p>' + escapeEmailHtml(line) + '</p>'),
      '<p><a style="display:inline-block;padding:12px 18px;border-radius:8px;background:#07634e;color:#fff" href="' +
        escapeEmailHtml(href) + '">' + linkLabel + '</a></p>',
      '</div>',
    ].join(''),
  };
}
