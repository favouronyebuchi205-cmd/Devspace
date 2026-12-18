const { withInfoPlist } = require("@expo/config-plugins");

const SABI_QUERY_SCHEMES = [
  "whatsapp",
  "youtube",
  "instagram",
  "tg",
  "comgooglemaps",
  "googlechrome"
];

module.exports = function withSabiAppSchemes(config) {
  return withInfoPlist(config, config => {
    const current = config.modResults.LSApplicationQueriesSchemes || [];
    config.modResults.LSApplicationQueriesSchemes = [
      ...new Set([...current, ...SABI_QUERY_SCHEMES])
    ];
    return config;
  });
};
