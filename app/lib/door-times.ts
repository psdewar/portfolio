// 9:00AM → 9:00PM, 30-min increments
const formatClock = (minutes: number) => {
  const dayMin = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(dayMin / 60);
  const min = dayMin % 60;
  const ampm = h < 12 ? "AM" : "PM";
  const h12 = h % 12 || 12;
  return `${h12}:${String(min).padStart(2, "0")}${ampm}`;
};

export const DOOR_TIMES = Array.from({ length: 25 }, (_, i) => formatClock(540 + i * 30)); // 540 = 9:00AM in minutes
