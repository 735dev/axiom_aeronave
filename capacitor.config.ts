import type { CapacitorConfig } from '@capacitor/cli';

/**
 * `CAP_DEBUG_REAL=1` arma la variante de prueba contra un backend local por HTTP
 * (`http://10.0.2.2:8100` desde el emulador): el WebView sirve la app en `http://localhost`
 * para no chocar con contenido mixto. Solo la usa `npm run android:apk:real`; el APK normal y
 * el de producción conservan el esquema HTTPS por defecto.
 *
 * `CAP_QA=1` abre el sitio público de QA por HTTPS. El certificado cubre
 * `aereo.axiomcoretech.com`. El WebView carga ese origen.
 */
const debugReal = process.env.CAP_DEBUG_REAL === '1';
const qa = process.env.CAP_QA === '1';
// El teléfono conectado carga el Vite de esta máquina (adb reverse 3000) para
// ver el frente local. El origen http://localhost:3000 es el que QA acepta.
const device = process.env.CAP_DEVICE === '1';

const config: CapacitorConfig = {
  appId: 'com.axiom.aeronaves',
  appName: 'Aeronaves',
  webDir: 'build',
  // Android 15+ dibuja el WebView debajo de la barra de estado. Sin este
  // margen la marca y el menú quedan tapados por el reloj y el gesto de inicio.
  android: {
    adjustMarginsForEdgeToEdge: 'force',
  },
  ...(device
    ? {
        server: {
          url: 'http://localhost:3000',
          cleartext: true,
          androidScheme: 'http' as const,
          allowNavigation: ['localhost', 'aereo.axiomcoretech.com'],
        },
      }
    : qa
      ? {
          server: {
            url: 'https://aereo.axiomcoretech.com',
            allowNavigation: ['aereo.axiomcoretech.com'],
          },
        }
      : debugReal
        ? { server: { androidScheme: 'http' as const } }
        : {}),
};

export default config;
