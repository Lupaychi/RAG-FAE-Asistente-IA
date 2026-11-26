import app from './app.js';
import { config } from './config.js';

app.listen(config.port, () => {
  console.log(`Asistente FAE (Node + Express) activo en http://localhost:${config.port}`);
});
