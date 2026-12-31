import { useEffect, useState } from 'react';
import { fetchStoreConfig } from '../services/dbService';

/**
 * Store configuration shared by the storefront and admin (delivery fee, free-delivery threshold, ...).
 * The database is the source of truth. DEFAULT_STORE_CONFIG is only what shows before the first load
 * or if the backend cannot be reached; the backend recomputes every order total with its own values.
 *
 * To add a setting: add it to DEFAULT_STORE_CONFIG and STORE_CONFIG_FIELDS here, and to
 * SETTINGS_SCHEMA in the backend (src/services/settingsService.js).
 */
export const DEFAULT_STORE_CONFIG = {
  standardDeliveryFeeLKR: 390,
  freeDeliveryThresholdLKR: 8500
};

// Drives the admin "Store Configuration" form.
export const STORE_CONFIG_FIELDS = [
  {
    group: 'Delivery',
    key: 'standardDeliveryFeeLKR',
    label: 'Standard delivery fee',
    help: 'Island-wide courier fee charged on orders below the free-delivery threshold.',
    unit: 'LKR',
    min: 0
  },
  {
    group: 'Delivery',
    key: 'freeDeliveryThresholdLKR',
    label: 'Free delivery threshold',
    help: 'Orders with a subtotal at or above this amount get complimentary delivery. Set 0 to make all delivery free.',
    unit: 'LKR',
    min: 0
  }
];

export const calculateDeliveryFee = (subtotal, config = DEFAULT_STORE_CONFIG) => {
  if (!subtotal || subtotal <= 0) return 0;
  if (subtotal >= config.freeDeliveryThresholdLKR) return 0;
  return config.standardDeliveryFeeLKR;
};

let current = { ...DEFAULT_STORE_CONFIG };
let loadPromise = null;
const listeners = new Set();

const emit = () => listeners.forEach((fn) => fn(current));

/** Replace the cached config (used after the admin saves). */
export function setStoreConfig(next) {
  current = { ...DEFAULT_STORE_CONFIG, ...next };
  emit();
}

function load(force = false) {
  if (!loadPromise || force) {
    loadPromise = fetchStoreConfig()
      .then(setStoreConfig)
      .catch((err) => {
        console.warn('Store config unavailable, using defaults:', err.message);
        loadPromise = null; // retry on next mount
      });
  }
  return loadPromise;
}

/** Current store config; loads once from the backend and updates when it changes. */
export function useStoreConfig() {
  const [config, setConfig] = useState(current);
  useEffect(() => {
    listeners.add(setConfig);
    setConfig(current);
    load();
    return () => listeners.delete(setConfig);
  }, []);
  return config;
}

export const reloadStoreConfig = () => load(true);
