// =====================================================
// almacen-documentos.js  ·  VERSIÓN SUPABASE
//
// Imágenes  -> Supabase Storage (bucket privado "documentos")
// Estados   -> tabla public.documentos_usuario
//
// Mantiene el mismo contrato que la versión local, así que
// proceso.js NO hay que tocarlo:
//
//   ctx  = { pais: "espana", visado: "<id del visado>" }
//   cargar(ctx)                          -> { [idx]: { foto, estado, listo } }
//   guardarFoto(ctx, idx, blob, estado, listo)
//   guardarListo(ctx, idx, listo)
//   quitarFoto(ctx, idx)
//
// Requiere que antes se hayan cargado supabase-config.js (clienteSupabase)
// y que el usuario tenga sesión iniciada (proteger.js).
// =====================================================

var Almacen = (function () {
  var MODO = "supabase";
  var BUCKET = "documentos";
  var TABLA = "documentos_usuario";
  var SEGUNDOS_URL = 60 * 60;   // las fotos se muestran con un enlace temporal de 1 hora

  async function usuarioId() {
    var r = await clienteSupabase.auth.getSession();
    var sesion = r.data && r.data.session;
    if (!sesion) { throw new Error("Tu sesión ha caducado. Vuelve a iniciar sesión."); }
    return sesion.user.id;
  }

  function ruta(uid, c, idx) {
    // La primera carpeta DEBE ser el id del usuario (lo exigen las políticas de seguridad)
    return uid + "/" + c.pais + "/" + c.visado + "/" + idx + ".jpg";
  }

  function fallo(error, texto) {
    if (error) {
      console.error(texto, error);
      throw new Error(texto + (error.message ? " (" + error.message + ")" : ""));
    }
  }

  // Crea o actualiza SOLO las columnas que se le pasan
  async function guardarFila(uid, c, idx, campos) {
    var fila = Object.assign(
      { user_id: uid, pais: c.pais, visado: c.visado, idx: Number(idx), updated_at: new Date().toISOString() },
      campos
    );
    var r = await clienteSupabase
      .from(TABLA)
      .upsert(fila, { onConflict: "user_id,pais,visado,idx" });
    fallo(r.error, "No se ha podido guardar el estado del documento");
  }

  return {
    modo: MODO,

    cargar: async function (c) {
      var uid = await usuarioId();
      var r = await clienteSupabase
        .from(TABLA)
        .select("idx, estado, listo, ruta")
        .eq("user_id", uid)
        .eq("pais", c.pais)
        .eq("visado", c.visado);
      fallo(r.error, "No se han podido cargar tus documentos");

      var filas = r.data || [];
      var salida = {};
      filas.forEach(function (f) {
        salida[f.idx] = { estado: f.estado || null, listo: !!f.listo, foto: null, _ruta: f.ruta };
      });

      // Enlaces temporales para ver las fotos (el bucket es privado)
      var rutas = filas.filter(function (f) { return f.ruta; }).map(function (f) { return f.ruta; });
      if (rutas.length) {
        var firmadas = await clienteSupabase.storage.from(BUCKET).createSignedUrls(rutas, SEGUNDOS_URL);
        if (!firmadas.error) {
          var porRuta = {};
          firmadas.data.forEach(function (x) { if (x.signedUrl) { porRuta[x.path] = x.signedUrl; } });
          for (var idx in salida) {
            if (salida[idx]._ruta) { salida[idx].foto = porRuta[salida[idx]._ruta] || null; }
          }
        }
      }
      for (var k in salida) { delete salida[k]._ruta; }
      return salida;
    },

    guardarFoto: async function (c, idx, blob, estado, listo) {
      var uid = await usuarioId();
      var r = ruta(uid, c, idx);

      var subida = await clienteSupabase.storage.from(BUCKET).upload(r, blob, {
        upsert: true,                    // si ya había foto, la sustituye
        contentType: "image/jpeg",
        cacheControl: "0"
      });
      fallo(subida.error, "No se ha podido subir la foto");

      await guardarFila(uid, c, idx, { estado: estado || null, listo: !!listo, ruta: r });
    },

    guardarListo: async function (c, idx, listo) {
      var uid = await usuarioId();
      await guardarFila(uid, c, idx, { listo: !!listo });
    },

    quitarFoto: async function (c, idx) {
      var uid = await usuarioId();
      var r = ruta(uid, c, idx);

      var borrado = await clienteSupabase.storage.from(BUCKET).remove([r]);
      fallo(borrado.error, "No se ha podido borrar la foto");

      await guardarFila(uid, c, idx, { estado: null, ruta: null });
    }
  };
})();
