// Central configuration. Everything that is "a decision" lives here, not in the code.
module.exports = {
  // Minimum confidence (0..1) to show the follow-up question. Below it the customer sees nothing extra.
  CONFIDENCE_MIN: Number(process.env.CONFIDENCE_MIN || 0.7),
  MODEL: process.env.CLASSIFIER_MODEL || 'claude-haiku-5-5',
  CLASSIFY_TIMEOUT_MS: Number(process.env.CLASSIFY_TIMEOUT_MS || 8000),

  brands: {
    fudo: {
      name: 'Fudo',
      lang: 'es',
      // Review invitation for promoters (score 9-10): G2 only, same link for every country (one Fudo listing). Capterra dropped 2026-12-10.
      reviews: [{ id: 'g2', label: 'G2', url: 'https://www.g2.com/products/fudo/take_survey' }],
    },
    deli: {
      name: 'Deli',
      lang: 'pt',
      // No Deli listing exists on G2 or Capterra yet (checked 2026-12-02). Until it does, keep the Google review that the Tally form used.
      reviews: [{ id: 'google', label: 'Google', url: 'https://g.page/r/CZuAROwSfomxEBM/review' }],
    },
  },
};
