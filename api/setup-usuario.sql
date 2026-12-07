-- setup-usuario.sql — usuario de BD que usa la API (config.js -> DB.user / DB.password)
-- setup.sql crea el esquema pero no este usuario, y sin él la API recibe
-- "Access denied for user 'gymnebula'@'localhost'".
-- Ejecutar como root DESPUÉS de setup.sql:  mysql -u root < setup-usuario.sql
-- Privilegios mínimos: la API solo lee e inserta (no borra ni altera tablas).
-- Si la API corre en otra máquina que la BD, cambiar 'localhost' por la IP/host de la API.
CREATE USER IF NOT EXISTS 'gymnebula'@'localhost' IDENTIFIED BY 'GymNeb2026!';
GRANT SELECT, INSERT ON gymnebula.* TO 'gymnebula'@'localhost';
FLUSH PRIVILEGES;
