// Configuración de la aplicación — GymNebula (API)
// (V8) Los secretos vienen de variables de entorno. En producción los inyecta systemd desde
// /etc/gymnebula/api.env (root:gymnebula 640), que genera infra/app/desplegar.sh y NO está en Git.
// Los valores de abajo son solo un apaño para desarrollo/tests en local; nunca para producción.
module.exports = {
  JWT_SECRET: process.env.JWT_SECRET || 'dev-inseguro-solo-local',
  DB: {
    host: process.env.DB_HOST || '127.0.0.1',
    user: process.env.DB_USER || 'gymnebula',
    password: process.env.DB_PASSWORD || 'GymNeb2026!',
    database: process.env.DB_NAME || 'gymnebula'
  },
  PUERTO: Number(process.env.API_PUERTO || 3000)
};
