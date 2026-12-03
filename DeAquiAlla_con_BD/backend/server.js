require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');

const app = express();
app.use(cors());
app.use(express.json());
const path = require('path');
app.use(express.static(path.join(__dirname, '../DeAquiAlla')));


/* ---------- Conexión a MySQL ---------- */
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '3306', 10),
  database: process.env.DB_NAME || 'DeAquiAlla',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD,
  waitForConnections: true,
  connectionLimit: 10,
  ssl: { rejectUnauthorized: false }
});


function fechaHoy() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

/* ---------- GET /api/rutas ---------- */
app.get('/api/rutas', async (req, res) => {
  try {
    const [filas] = await pool.query(
      'SELECT Codigo, Origen, Destino, HoraSalida, HoraLlegada, Precio FROM Ruta ORDER BY IdRuta'
    );
    res.json(filas);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudieron leer las rutas.' });
  }
});

/* ---------- POST /api/reservas ---------- */
app.post('/api/reservas', async (req, res) => {
  const b = req.body || {};
  const pasajes = parseInt(b.pasajes, 10);

  // Validación en el servidor (nunca confiar solo en el navegador)
  if (!/^\d{8}$/.test(b.dni || '')) return res.status(400).json({ error: 'El DNI debe tener 8 dígitos.' });
  if (!/^\d{9}$/.test(b.telefono || '')) return res.status(400).json({ error: 'El teléfono debe tener 9 dígitos.' });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.correo || '')) return res.status(400).json({ error: 'Correo no válido.' });
  if (!b.nombres || !b.apellidos) return res.status(400).json({ error: 'Faltan nombres o apellidos.' });
  if (!pasajes || pasajes < 1 || pasajes > 10) return res.status(400).json({ error: 'Cantidad de pasajes no válida (1 a 10).' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fecha || '') || b.fecha < fechaHoy()) return res.status(400).json({ error: 'La fecha de viaje no es válida.' });
  const confirmacion = b.confirmacion === 'telefono' ? 'telefono' : 'correo';

  const conexion = await pool.getConnection();
  try {
    await conexion.beginTransaction();

    // 1. Ruta (el precio sale de la base de datos, no del navegador)
    const [rutas] = await conexion.execute(
      'SELECT IdRuta, Origen, Destino, HoraSalida, HoraLlegada, Precio FROM Ruta WHERE Codigo = ?',
      [b.ruta]
    );
    if (rutas.length === 0) {
      await conexion.rollback();
      return res.status(400).json({ error: 'La ruta elegida no existe.' });
    }
    const ruta = rutas[0];
    const precio = Number(ruta.Precio);
    const total = precio * pasajes;

    // 2. Pasajero (si el DNI ya existe, se actualizan sus datos)
    const [pas] = await conexion.execute(
      `INSERT INTO Pasajero (Dni, Nombres, Apellidos, Telefono, Correo)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         Nombres = VALUES(Nombres), Apellidos = VALUES(Apellidos),
         Telefono = VALUES(Telefono), Correo = VALUES(Correo),
         IdPasajero = LAST_INSERT_ID(IdPasajero)`,
      [b.dni, b.nombres.trim(), b.apellidos.trim(), b.telefono, b.correo.trim()]
    );
    const idPasajero = pas.insertId;

    // 3. Reserva
    const [ins] = await conexion.execute(
      `INSERT INTO Reserva (IdPasajero, IdRuta, FechaViaje, Cantidad, Total, Confirmacion)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [idPasajero, ruta.IdRuta, b.fecha, pasajes, total, confirmacion]
    );
    const idReserva = ins.insertId;
    const numero = 'B001-' + String(idReserva).padStart(6, '0');

    await conexion.execute('UPDATE Reserva SET NumeroBoleta = ? WHERE IdReserva = ?', [numero, idReserva]);

    const [emi] = await conexion.execute('SELECT FechaEmision FROM Reserva WHERE IdReserva = ?', [idReserva]);

    await conexion.commit();

    res.status(201).json({
      numero: numero,
      emision: emi[0].FechaEmision,
      ruta: ruta.Origen + ' - ' + ruta.Destino,
      salida: ruta.HoraSalida,
      llegada: ruta.HoraLlegada,
      precio: precio,
      pasajes: pasajes,
      total: total
    });
  } catch (error) {
    try { await conexion.rollback(); } catch (e) { /* sin transacción abierta */ }
    console.error(error);
    res.status(500).json({ error: 'No se pudo registrar la reserva.' });
  } finally {
    conexion.release();
  }
});

/* ---------- POST /api/mensajes ---------- */
app.post('/api/mensajes', async (req, res) => {
  const b = req.body || {};
  if (!b.nombre || !b.correo || !b.motivo || !b.asunto || !b.mensaje) {
    return res.status(400).json({ error: 'Completa todos los campos.' });
  }
  try {
    await pool.execute(
      'INSERT INTO Mensaje (Nombre, Correo, Motivo, Asunto, Texto) VALUES (?, ?, ?, ?, ?)',
      [b.nombre.trim(), b.correo.trim(), b.motivo, b.asunto.trim(), b.mensaje.trim()]
    );
    res.status(201).json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudo guardar el mensaje.' });
  }
});
 /* ---------- GET /api/reportes/ventas-ruta ---------- */
app.get('/api/reportes/ventas-ruta', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT ru.Origen, ru.Destino, 
             COUNT(r.IdReserva) AS TotalReservas,
             COALESCE(SUM(r.Cantidad), 0) AS BoletosVendidos,
             COALESCE(SUM(r.Total), 0) AS TotalRecaudado
      FROM Ruta ru
      LEFT JOIN Reserva r ON ru.IdRuta = r.IdRuta
      GROUP BY ru.IdRuta, ru.Origen, ru.Destino
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Error al generar el reporte de rutas.' });
  }
});

/* ---------- GET /api/reportes/reservas ---------- */
app.get('/api/reportes/reservas', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT r.NumeroBoleta, p.Dni, CONCAT(p.Nombres, ' ', p.Apellidos) AS Pasajero,
             CONCAT(ru.Origen, ' - ', ru.Destino) AS Ruta,
             DATE_FORMAT(r.FechaViaje, '%Y-%m-%d') AS FechaViaje,
             r.Cantidad, r.Total
      FROM Reserva r
      JOIN Pasajero p ON r.IdPasajero = p.IdPasajero
      JOIN Ruta ru ON r.IdRuta = ru.IdRuta
      ORDER BY r.FechaEmision DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Error al generar el reporte de reservas.' });
  }
});

/* ---------- Arranque ---------- */
const puerto = process.env.PORT || 3000;

pool.query('SELECT 1')
  .then(() => {
    console.log('Conectado a MySQL (' + (process.env.DB_NAME || 'DeAquiAlla') + ')');
    app.listen(puerto, () => console.log('API lista en http://localhost:' + puerto));
  })
  .catch((error) => {
    console.error('No se pudo conectar a MySQL:', error.message);
    process.exit(1);
  });
 

