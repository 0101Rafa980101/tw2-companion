// Configuração do electron-builder. A assinatura Windows só entra quando há certificado no ambiente.
import fs from "node:fs";

const pkg = JSON.parse(fs.readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const build = { ...pkg.build, forceCodeSigning: false };

const azure = process.env.AZURE_TENANT_ID && process.env.AZURE_CLIENT_ID && process.env.AZURE_CLIENT_SECRET
  && process.env.AZURE_CODE_SIGNING_ENDPOINT && process.env.AZURE_CODE_SIGNING_ACCOUNT && process.env.AZURE_CERT_PROFILE_NAME;

if (azure) {
  build.win = {
    ...build.win,
    azureSignOptions: {
      publisherName: process.env.AZURE_PUBLISHER_NAME || pkg.author,
      endpoint: process.env.AZURE_CODE_SIGNING_ENDPOINT,
      certificateProfileName: process.env.AZURE_CERT_PROFILE_NAME,
      codeSigningAccountName: process.env.AZURE_CODE_SIGNING_ACCOUNT
    }
  };
} else if (process.env.CSC_LINK) {
  build.win = { ...build.win, signtoolOptions: { signingHashAlgorithms: ["sha256"] } };
}

export default build;
