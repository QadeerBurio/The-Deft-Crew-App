import { useEffect, useState } from "react";

let location = null;
let expiry;
const listeners = new Set();

export function publishJobsCity(userId, city) {
  if (!userId || (!city && location?.userId !== String(userId))) return;
  clearTimeout(expiry);
  location = city ? { userId: String(userId), city } : null;
  listeners.forEach((listener) => listener(location));
  if (city) expiry = setTimeout(() => publishJobsCity(userId, ""), 10 * 60 * 1000);
}

export function useJobsDeviceCity(userId) {
  const [value, setValue] = useState(location);
  useEffect(() => {
    listeners.add(setValue);
    setValue(location);
    return () => { listeners.delete(setValue); };
  }, []);
  return value?.userId === String(userId) ? value.city : "";
}
