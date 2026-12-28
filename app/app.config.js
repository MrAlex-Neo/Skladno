// Дата сборки попадает в приложение сама и видна в «О приложении».
module.exports = ({ config }) => ({ ...config, extra: { ...config.extra, updated: Date.now() } })
