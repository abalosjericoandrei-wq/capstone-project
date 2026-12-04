export function formatOrderUnit(unit: { serial_number: string; motor_number: string }) {
  return `SN: ${unit.serial_number} · Motor: ${unit.motor_number}`;
}