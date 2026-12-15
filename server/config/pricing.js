const CURRENCY = "INR";

// Prices in integer paise per report length slab (e.g., 9900 = Rs. 99.00).
// Set any slab to null to disable checkout for that length.
const SLABS = {
  "10-15": 9900,
  "10-20": 9900,
  "10-30": 9900,
  "10-40": 9900,
  "10-50": 9900
};

function getPricePaise(range) {
  if (!Object.prototype.hasOwnProperty.call(SLABS, range)) {
    return null;
  }
  const value = SLABS[range];
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    return null;
  }
  return value;
}

module.exports = {
  CURRENCY,
  SLABS,
  getPricePaise
};
