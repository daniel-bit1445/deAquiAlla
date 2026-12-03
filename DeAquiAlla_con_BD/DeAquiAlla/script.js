/* ==========================================================
   De Aqui Alla - script.js
   - Menú responsivo (todas las páginas)
   - Aviso flotante (toast)
   - Registro: cálculo del total, ventana flotante y boleta PDF
   - Contacto: confirmación de envío
   ========================================================== */

/* ---------- Dirección de la API (backend con MySQL) ---------- */
const API_URL = 'https://onrender.com';
const API = 'https://onrender.com/api';


/* ---------- Rutas (datos de respaldo; se reemplazan con los de la base de datos) ---------- */
let RUTAS = {
  'lima-huancayo': { nombre: 'Lima - Huancayo', precio: 45, salida: '07:00 am', llegada: '02:00 pm' },
  'huancayo-lima': { nombre: 'Huancayo - Lima', precio: 45, salida: '09:00 pm', llegada: '04:00 am' },
  'lima-jauja': { nombre: 'Lima - Jauja', precio: 40, salida: '08:30 am', llegada: '03:30 pm' },
  'jauja-lima': { nombre: 'Jauja - Lima', precio: 40, salida: '10:00 pm', llegada: '05:00 am' }
};

/* Carga las rutas desde la base de datos */
async function cargarRutas() {
  try {
    const respuesta = await fetch(API + '/rutas');
    const filas = await respuesta.json();
    const nuevas = {};
    filas.forEach((f) => {
      nuevas[f.Codigo] = {
        nombre: f.Origen + ' - ' + f.Destino,
        precio: Number(f.Precio),
        salida: f.HoraSalida,
        llegada: f.HoraLlegada
      };
    });
    RUTAS = nuevas;
  } catch (error) {
    /* Sin servidor: se usan los datos de respaldo */
  }
}

cargarRutas();

/* ---------- Menú responsivo ---------- */
const botonMenu = document.getElementById('menu-toggle');
const menu = document.getElementById('menu');

if (botonMenu && menu) {
  botonMenu.addEventListener('click', () => {
    const abierto = menu.classList.toggle('abierto');
    botonMenu.setAttribute('aria-expanded', abierto);
    botonMenu.setAttribute('aria-label', abierto ? 'Cerrar menú' : 'Abrir menú');
    botonMenu.innerHTML = abierto
      ? '<i class="fa-solid fa-xmark" aria-hidden="true"></i>'
      : '<i class="fa-solid fa-bars" aria-hidden="true"></i>';
  });
}

/* ---------- Aviso flotante (toast) ---------- */
function mostrarAviso(texto) {
  const aviso = document.createElement('div');
  aviso.className = 'toast';
  aviso.setAttribute('role', 'status');
  aviso.textContent = texto;
  document.body.appendChild(aviso);

  setTimeout(() => aviso.classList.add('visible'), 10);
  setTimeout(() => {
    aviso.classList.remove('visible');
    setTimeout(() => aviso.remove(), 400);
  }, 3500);
}

/* ---------- Contacto ---------- */
const formContacto = document.getElementById('form-contacto');

if (formContacto) {
  formContacto.addEventListener('submit', async (evento) => {
    evento.preventDefault();

    const datos = {
      nombre: document.getElementById('nombre').value.trim(),
      correo: document.getElementById('correo').value.trim(),
      motivo: document.getElementById('motivo').value,
      asunto: document.getElementById('asunto').value.trim(),
      mensaje: document.getElementById('mensaje').value.trim()
    };

    try {
      const respuesta = await fetch(API + '/mensajes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(datos)
      });
      if (!respuesta.ok) {
        throw new Error('Error del servidor');
      }
      mostrarAviso('Gracias, ' + datos.nombre + '. Tu mensaje fue enviado.');
      formContacto.reset();
    } catch (error) {
      mostrarAviso('No se pudo enviar el mensaje. Revisa que el servidor esté encendido.');
    }
  });
}

/* ---------- Registro / reserva ---------- */
const formReserva = document.getElementById('form-reserva');

if (formReserva) {
  const selectRuta = document.getElementById('ruta');
  const inputFecha = document.getElementById('fecha');
  const inputPasajes = document.getElementById('pasajes');
  const textoPrecio = document.getElementById('precio-unit');
  const textoTotal = document.getElementById('total');

  const modal = document.getElementById('modal');
  const modalTexto = document.getElementById('modal-texto');
  const botonDescargar = document.getElementById('btn-descargar');
  const botonCerrar = document.getElementById('btn-cerrar');

  let ultimaReserva = null;

  /* Fecha mínima = hoy (hora local) */
  const ahora = new Date();
  const hoy = ahora.getFullYear() + '-' +
    String(ahora.getMonth() + 1).padStart(2, '0') + '-' +
    String(ahora.getDate()).padStart(2, '0');
  inputFecha.setAttribute('min', hoy);

  /* Total en vivo */
  function actualizarTotal() {
    const ruta = RUTAS[selectRuta.value];
    const pasajes = parseInt(inputPasajes.value, 10) || 0;
    const precio = ruta ? ruta.precio : 0;
    textoPrecio.textContent = precio.toFixed(2);
    textoTotal.textContent = (precio * pasajes).toFixed(2);
  }

  selectRuta.addEventListener('change', actualizarTotal);
  inputPasajes.addEventListener('input', actualizarTotal);

  /* Ventana flotante */
  function mostrarModal(d) {
    modalTexto.textContent =
      'Reserva ' + d.numero + ': ' + d.ruta + ', ' + d.fechaViaje + ' (salida ' + d.salida + '). ' +
      d.pasajes + ' pasaje(s) - Total: S/ ' + d.total.toFixed(2) + '. Tu boleta se descargó en PDF.';
    modal.hidden = false;
    botonDescargar.focus();
  }

  function cerrarModal() {
    modal.hidden = true;
  }

  botonCerrar.addEventListener('click', cerrarModal);
  modal.addEventListener('click', (evento) => {
    if (evento.target === modal) {
      cerrarModal();
    }
  });
  document.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape' && !modal.hidden) {
      cerrarModal();
    }
  });

  botonDescargar.addEventListener('click', () => {
    if (ultimaReserva) {
      generarBoleta(ultimaReserva);
    }
  });

  function formatearFecha(iso) {
    const partes = iso.split('-');
    return partes[2] + '/' + partes[1] + '/' + partes[0];
  }

  /* Carga el logo para ponerlo en el PDF (si no existe, la boleta sale sin logo) */
  function cargarLogo(src) {
    return new Promise((resolver) => {
      const img = new Image();
      img.onload = () => {
        try {
          const lienzo = document.createElement('canvas');
          lienzo.width = img.naturalWidth;
          lienzo.height = img.naturalHeight;
          lienzo.getContext('2d').drawImage(img, 0, 0);
          resolver({ data: lienzo.toDataURL('image/png'), ancho: img.naturalWidth, alto: img.naturalHeight });
        } catch (error) {
          resolver(null);
        }
      };
      img.onerror = () => resolver(null);
      img.src = src;
    });
  }

  /* ---------- Boleta en PDF (jsPDF) ---------- */
  async function generarBoleta(d) {
    if (!window.jspdf) {
      mostrarAviso('No se pudo cargar el generador de PDF. Revisa tu conexión a internet.');
      return false;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a5' });
    const ancho = doc.internal.pageSize.getWidth();
    const margen = 12;
    const derecha = ancho - margen;

    /* Cabecera azul */
    doc.setFillColor(0, 0, 139);
    doc.rect(0, 0, ancho, 30, 'F');
    doc.setFillColor(255, 165, 0);
    doc.rect(0, 30, ancho, 1.5, 'F');

    let xTitulo = margen;
    const logo = await cargarLogo('img/logo.png');
    if (logo) {
      const alto = 20;
      const anchoLogo = alto * logo.ancho / logo.alto;
      doc.addImage(logo.data, 'PNG', margen, 5, anchoLogo, alto);
      xTitulo = margen + anchoLogo + 4;
    }

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text('De Aqui Alla', xTitulo, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('Transporte interprovincial', xTitulo, 21);

    /* Título y número */
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('BOLETA DE VENTA', ancho / 2, 42, { align: 'center' });
    doc.setTextColor(0, 0, 139);
    doc.setFontSize(12);
    doc.text('N° ' + d.numero, ancho / 2, 49, { align: 'center' });

    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('Fecha de emisión: ' + d.emision.toLocaleString('es-PE'), ancho / 2, 55, { align: 'center' });

    /* Función para dibujar un título de sección */
    let y = 64;
    function seccion(titulo) {
      doc.setFillColor(220, 220, 220);
      doc.rect(margen, y - 4.5, ancho - margen * 2, 6.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(0, 0, 139);
      doc.text(titulo, margen + 2, y);
      doc.setTextColor(0, 0, 0);
      y += 8;
    }

    function linea(etiqueta, valor) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(etiqueta, margen + 2, y);
      doc.setFont('helvetica', 'normal');
      doc.text(String(valor), margen + 42, y);
      y += 6;
    }

    seccion('DATOS DEL PASAJERO');
    linea('Nombre:', d.nombre);
    linea('DNI:', d.dni);
    linea('Teléfono:', d.telefono);
    linea('Correo:', d.correo);

    y += 2;
    seccion('DATOS DEL VIAJE');
    linea('Ruta:', d.ruta);
    linea('Fecha de viaje:', d.fechaViaje);
    linea('Hora de salida:', d.salida);
    linea('Hora de llegada:', d.llegada);

    /* Detalle (tabla) */
    y += 4;
    doc.setFillColor(255, 165, 0);
    doc.rect(margen, y - 5, ancho - margen * 2, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(0, 0, 0);
    doc.text('Descripción', margen + 2, y);
    doc.text('Cant.', margen + 70, y, { align: 'center' });
    doc.text('P. unit.', margen + 90, y, { align: 'right' });
    doc.text('Importe', derecha - 2, y, { align: 'right' });

    y += 8;
    doc.setFont('helvetica', 'normal');
    doc.text('Pasaje ' + d.ruta, margen + 2, y);
    doc.text(String(d.pasajes), margen + 70, y, { align: 'center' });
    doc.text('S/ ' + d.precio.toFixed(2), margen + 90, y, { align: 'right' });
    doc.text('S/ ' + d.total.toFixed(2), derecha - 2, y, { align: 'right' });

    y += 4;
    doc.setDrawColor(150, 150, 150);
    doc.line(margen, y, derecha, y);

    /* Total */
    y += 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(0, 0, 139);
    doc.text('TOTAL: S/ ' + d.total.toFixed(2), derecha - 2, y, { align: 'right' });

    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    y += 8;
    doc.text('Confirmación por: ' + d.confirmacion, margen + 2, y);

    /* Pie */
    const altoPagina = doc.internal.pageSize.getHeight();
    doc.setDrawColor(255, 165, 0);
    doc.setLineWidth(0.8);
    doc.line(margen, altoPagina - 24, derecha, altoPagina - 24);
    doc.setFontSize(8);
    doc.setTextColor(90, 90, 90);
    doc.text('Gracias por viajar con De Aqui Alla', ancho / 2, altoPagina - 18, { align: 'center' });
    doc.text('Av. Principal 123, Jauja, Junín - contacto@DeAquiAlla.com', ancho / 2, altoPagina - 13, { align: 'center' });
    doc.setFontSize(7);
    doc.text('Documento de demostración (proyecto académico), sin validez tributaria.', ancho / 2, altoPagina - 8, { align: 'center' });

    doc.save('Boleta_' + d.numero + '.pdf');
    return true;
  }

  /* ---------- Envío del formulario (guarda en la base de datos) ---------- */
  formReserva.addEventListener('submit', async (evento) => {
    evento.preventDefault();

    const pasajes = parseInt(inputPasajes.value, 10);
    const confirmacion = document.querySelector('input[name="confirmacion"]:checked');

    const envio = {
      nombres: document.getElementById('nombre').value.trim(),
      apellidos: document.getElementById('apellido').value.trim(),
      dni: document.getElementById('dni').value.trim(),
      telefono: document.getElementById('telefono').value.trim(),
      correo: document.getElementById('correo').value.trim(),
      ruta: selectRuta.value,
      fecha: inputFecha.value,
      pasajes: pasajes,
      confirmacion: confirmacion ? confirmacion.value : 'correo'
    };

    if (!RUTAS[envio.ruta] || !pasajes || pasajes < 1 || pasajes > 10) {
      mostrarAviso('Revisa la ruta y la cantidad de pasajes (de 1 a 10).');
      return;
    }

    let respuesta;
    try {
      const peticion = await fetch(API + '/reservas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(envio)
      });
      respuesta = await peticion.json();
      if (!peticion.ok) {
        throw new Error(respuesta.error || 'No se pudo registrar la reserva.');
      }
    } catch (error) {
      mostrarAviso(error instanceof TypeError
        ? 'No hay conexión con el servidor. ¿Está encendido (node server.js)?'
        : error.message);
      return;
    }

    const datos = {
      numero: respuesta.numero,
      emision: new Date(respuesta.emision),
      nombre: envio.nombres + ' ' + envio.apellidos,
      dni: envio.dni,
      telefono: envio.telefono,
      correo: envio.correo,
      ruta: respuesta.ruta,
      salida: respuesta.salida,
      llegada: respuesta.llegada,
      fechaViaje: formatearFecha(envio.fecha),
      pasajes: respuesta.pasajes,
      precio: Number(respuesta.precio),
      total: Number(respuesta.total),
      confirmacion: envio.confirmacion === 'telefono' ? 'Teléfono' : 'Correo electrónico'
    };

    ultimaReserva = datos;
    await generarBoleta(datos);
    mostrarModal(datos);

    formReserva.reset();
    actualizarTotal();
  });
}
