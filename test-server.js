const http = require('http');
const express = require('express');

const app = express();
const port = 5000;

app.get('/', (req, res) => {
  res.send('Server is running!');
});

const server = http.createServer(app);

server.listen(port, () => {
  console.log(`Server is running on http://localhost:${port}`);
});
