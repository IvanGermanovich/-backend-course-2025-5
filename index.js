const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Command } = require('commander');
const superagent = require('superagent');

const program = new Command();

program
  .requiredOption('-h, --host <host>', 'server host')
  .requiredOption('-p, --port <port>', 'server port')
  .requiredOption('-c, --cache <path>', 'cache directory path');

program.parse(process.argv);

const options = program.opts();

const HOST = options.host;
const PORT = Number(options.port);
const CACHE_DIR = options.cache;

async function ensureCacheDirectory() {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    console.log(`Cache directory ready: ${CACHE_DIR}`);
  } catch (error) {
    console.error('Failed to create cache directory:', error.message);
    process.exit(1);
  }
}

function getFilePath(statusCode) {
  return path.join(CACHE_DIR, `${statusCode}.jpg`);
}

async function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];

    req.on('data', (chunk) => {
      chunks.push(chunk);
    });

    req.on('end', () => {
      resolve(Buffer.concat(chunks));
    });

    req.on('error', (error) => {
      reject(error);
    });
  });
}

async function fetchImageFromHttpCat(statusCode) {
  try {
    const response = await superagent
      .get(`https://http.cat/${statusCode}`)
      .buffer(true)
      .parse((res, callback) => {
        const data = [];

        res.on('data', (chunk) => {
          data.push(chunk);
        });

        res.on('end', () => {
          callback(null, Buffer.concat(data));
        });
      });

    return response.body;
  } catch (error) {
    return null;
  }
}

const server = http.createServer(async (req, res) => {
  const statusCode = req.url.slice(1);

  if (!statusCode) {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end('Status code is required in URL');
    return;
  }

  const filePath = getFilePath(statusCode);

  try {
    switch (req.method) {
      case 'GET': {
        try {
          const image = await fs.readFile(filePath);

          res.writeHead(200, {
            'Content-Type': 'image/jpeg'
          });

          res.end(image);
        } catch (error) {
          const image = await fetchImageFromHttpCat(statusCode);

          if (!image) {
            res.writeHead(404, {
              'Content-Type': 'text/plain'
            });

            res.end('Image not found');
            return;
          }

          await fs.writeFile(filePath, image);

          res.writeHead(200, {
            'Content-Type': 'image/jpeg'
          });

          res.end(image);
        }

        break;
      }

      case 'PUT': {
        const body = await readRequestBody(req);

        await fs.writeFile(filePath, body);

        res.writeHead(201, {
          'Content-Type': 'text/plain'
        });

        res.end('Image saved');
        break;
      }

      case 'DELETE': {
        try {
          await fs.unlink(filePath);

          res.writeHead(200, {
            'Content-Type': 'text/plain'
          });

          res.end('Image deleted');
        } catch (error) {
          res.writeHead(404, {
            'Content-Type': 'text/plain'
          });

          res.end('Image not found');
        }

        break;
      }

      default: {
        res.writeHead(405, {
          'Content-Type': 'text/plain'
        });

        res.end('Method Not Allowed');
      }
    }
  } catch (error) {
    console.error(error);

    res.writeHead(500, {
      'Content-Type': 'text/plain'
    });

    res.end('Internal Server Error');
  }
});

async function startServer() {
  await ensureCacheDirectory();

  server.listen(PORT, HOST, () => {
    console.log(`Server running at http://${HOST}:${PORT}`);
  });
}

startServer();
