// Central place for content shared across the whole system.
// Change a value here and every page, admin screen and message follows.

// Courier used for delivery and tracking
const COURIER_NAME = 'SLPost';

export const COURIER = {
  name: COURIER_NAME,
  upperName: COURIER_NAME.toUpperCase(),
  // Tracking page of the courier. The domain is still the previous one until
  // the SLPost tracking URL is confirmed; change it here only.
  trackingHost: 'track.citypak.lk',
  trackingUrl: 'https://track.citypak.lk/track',
};

// Shared label text. Built from COURIER so renaming the courier updates every label.
export const LABELS = {
  courierDispatchHeading: `${COURIER.upperName} COURIER EXPRESS DISPATCH & TRACKING`,
  testTrackingLong: `TEST ON ${COURIER.upperName}`,
  testTrackingShort: `TEST ${COURIER.upperName}`,
  trackWithCourier: `TRACK WITH ${COURIER.upperName}`,
};
