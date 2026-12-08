#!/usr/bin/env node
/**
 * Estimación de tamaño de documentos Firestore.
 *
 * SOLO LECTURA: utiliza listCollections(), listDocuments vía consultas limitadas
 * y lectura de snapshots. No contiene set/add/update/delete/batch ni escrituras.
 *
 * Seguridad:
 * - La credencial se obtiene exclusivamente de FIREBASE_SERVICE_ACCOUNT.
 * - Nunca imprime documentos ni valores de campos.
 * - No guardar la credencial en este repositorio público.
 *
 * Límite: máximo 500 documentos por ejecución (configurable con MAX_DOCUMENTS).
 * La estimación no incluye con exactitud índices, réplicas ni metadatos internos.
 */

import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const MAX_DOCUMENTS = Math.min(
  Math.max(Number.parseInt(process.env.MAX_DOCUMENTS || "500", 10) || 500, 1),
  5000
);

function loadServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) {
    throw new Error("Falta FIREBASE_SERVICE_ACCOUNT. No introduzcas la clave en el código.");
  }
  try {
    return JSON.parse(raw);
  } catch {
    try {
      return JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
    } catch {
      throw new Error("FIREBASE_SERVICE_ACCOUNT no es JSON válido ni JSON en Base64.");
    }
  }
}

function utf8(value) {
  return Buffer.byteLength(String(value), "utf8");
}

function fieldNameSize(name) {
  return utf8(name) + 1;
}

function referenceSize(ref) {
  // Tamaño aproximado del nombre completo de la referencia.
  return 16 + ref.path.split("/").reduce((n, part) => n + utf8(part) + 1, 0);
}

function estimateValue(value) {
  if (value === null || value === undefined) return 1;
  if (typeof value === "boolean") return 1;
  if (typeof value === "string") return utf8(value) + 1;
  if (typeof value === "number" || typeof value === "bigint") return 8;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return value.byteLength;
  if (value instanceof Date) return 8;

  if (value && typeof value.toDate === "function") return 8; // Timestamp
  if (value && typeof value.latitude === "number" && typeof value.longitude === "number") return 16;
  if (value && typeof value.path === "string") return referenceSize(value); // DocumentReference

  if (Array.isArray(value)) {
    return value.reduce((total, item) => total + estimateValue(item), 0);
  }

  if (typeof value === "object") {
    return 32 + Object.entries(value).reduce(
      (total, [key, item]) => total + fieldNameSize(key) + estimateValue(item),
      0
    );
  }
  return 0;
}

function estimateDocument(doc) {
  const documentName = referenceSize(doc.ref);
  const fields = Object.entries(doc.data()).reduce(
    (total, [key, value]) => total + fieldNameSize(key) + estimateValue(value),
    0
  );
  return documentName + fields + 32;
}

async function main() {
  const credential = loadServiceAccount();
  const app = getApps()[0] || initializeApp({ credential: cert(credential) });
  const db = getFirestore(app);

  const totals = {
    documents: 0,
    estimatedBytes: 0,
    collections: {},
    truncated: false
  };

  async function scanCollection(collectionRef) {
    const remaining = MAX_DOCUMENTS - totals.documents;
    if (remaining <= 0) {
      totals.truncated = true;
      return;
    }

    // Una consulta limitada: nunca descarga más documentos que el cupo restante.
    const snapshot = await collectionRef.limit(remaining).get();
    if (snapshot.size === remaining) totals.truncated = true;

    for (const doc of snapshot.docs) {
      if (totals.documents >= MAX_DOCUMENTS) {
        totals.truncated = true;
        return;
      }

      const bytes = estimateDocument(doc);
      totals.documents += 1;
      totals.estimatedBytes += bytes;
      totals.collections[collectionRef.id] =
        (totals.collections[collectionRef.id] || 0) + bytes;

      // Descubre subcolecciones sin imprimir ni exportar contenido.
      const subcollections = await doc.ref.listCollections();
      for (const subcollection of subcollections) {
        if (totals.documents >= MAX_DOCUMENTS) {
          totals.truncated = true;
          return;
        }
        await scanCollection(subcollection);
      }
    }
  }

  const rootCollections = await db.listCollections();
  for (const collection of rootCollections) {
    if (totals.documents >= MAX_DOCUMENTS) {
      totals.truncated = true;
      break;
    }
    await scanCollection(collection);
  }

  const bytes = totals.estimatedBytes;
  console.log(JSON.stringify({
    resultado: "Estimación de solo lectura",
    documentosLeidos: totals.documents,
    limiteDocumentos: MAX_DOCUMENTS,
    limiteAlcanzadoOPosibleTruncamiento: totals.truncated,
    bytesEstimadosDocumentos: bytes,
    kibibytesEstimados: Number((bytes / 1024).toFixed(2)),
    mebibytesEstimados: Number((bytes / 1024 / 1024).toFixed(4)),
    desglosePorColeccion: totals.collections,
    advertencia: "No es el tamaño facturable exacto: no incluye índices ni todos los metadatos internos. Si hay truncamiento, el total es solo una muestra."
  }, null, 2));
}

main().catch((error) => {
  // No imprimir credenciales ni datos de documentos.
  console.error("No se pudo completar la estimación:", error.message);
  process.exitCode = 1;
});
