const express = require('express');
const fs = require('fs');
const path = require('path');
const set = require('./settings');
const chalk = require('chalk');

const app = express();
const PORT = process.env.PORT || 4000;
const isVercel = Boolean(process.env.VERCEL);

const logger = {
    info: (message) => console.log(chalk.dim.blue('•') + chalk.dim(' info  - ') + message),
    ready: (message) => console.log(chalk.dim.green('•') + chalk.dim(' ready - ') + message),
    warn: (message) => console.log(chalk.dim.yellow('•') + chalk.dim(' warn  - ') + message),
    error: (message) => console.log(chalk.dim.red('•') + chalk.dim(' error - ') + message),
    event: (message) => console.log(chalk.dim.cyan('•') + chalk.dim(' event - ') + message)
};

app.set('trust proxy', true);
app.set('json spaces', 2);

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use('/', express.static(path.join(__dirname, '/')));
app.use('/', express.static(path.join(__dirname, 'pages')));
app.use('/', express.static(path.join(__dirname, 'docs')));

logger.info('Starting server initialization...');

app.use((req, res, next) => {
    const originalJson = res.json;
    res.json = function (data) {
        if (data && typeof data === 'object') {
            const statusCode = res.statusCode || 200;

            const responseData = {
                status: data.status,
                statusCode: statusCode,
                creator: set.author.toLowerCase(),
                ...data
            };

            return originalJson.call(this, responseData);
        }
        return originalJson.call(this, data);
    };
    next();
});

String.prototype.capitalize = function() {
    return this.charAt(0).toUpperCase() + this.slice(1);
};

logger.info('Loading scraper module...');
const Scraper = require('./lib/scrape.js');
global.scraper = new Scraper('./lib/scrape_file');
global.scrape = global.scraper.list();
global.scraper.load().catch((error) => {
    logger.error(`Failed to load scraper: ${error.message}`);
});

if (!isVercel && require.main === module) {
    setInterval(async () => {
        try {
            await global.scraper.load();
        } catch (error) {
            logger.error(`Failed to reload scraper: ${error.message}`);
        }
    }, 2000);
}

function loadEndpointsFromDirectory(directory, baseRoute = '') {
    let endpoints = [];
    const fullPath = path.join(__dirname, directory);

    if (!fs.existsSync(fullPath)) {
        logger.warn(`Directory not found: ${fullPath}`);
        return endpoints;
    }

    logger.info(`Scanning directory: ${directory}...`);
    const items = fs.readdirSync(fullPath);

    items.forEach(item => {
        const itemPath = path.join(fullPath, item);
        const stats = fs.statSync(itemPath);

        if (stats.isDirectory()) {
            console.log('');
            logger.info(`Found subdirectory: ${item}`);
            const nestedEndpoints = loadEndpointsFromDirectory(
                path.join(directory, item),
                `${baseRoute}/${item}`
            );
            endpoints = [...endpoints, ...nestedEndpoints];
        } else if (stats.isFile() && item.endsWith('.js')) {
            try {
                const mod = require(itemPath);

                if (mod && mod.run && typeof mod.run === 'function') {
                    const endpointName = item.replace('.js', '');
                    const endpointPath = `${baseRoute}/${endpointName}`;

                    app.all(endpointPath, mod.run);

                    let fullPathWithParams = endpointPath;
                    if (mod.params && mod.params.length > 0) {
                        fullPathWithParams += '?' + mod.params.map(param => `${param}=`).join('&');
                    }

                    const category = mod.category || 'Other';
                    const categoryIndex = endpoints.findIndex(endpoint => endpoint.name === category);

                    if (categoryIndex === -1) {
                        endpoints.push({
                            name: category,
                            items: []
                        });
                    }

                    const categoryObj = endpoints.find(endpoint => endpoint.name === category);

                    const endpointObj = {};
                    endpointObj[mod.name || endpointName] = {
                        desc: mod.desc || 'No description provided',
                        path: fullPathWithParams
                    };

                    categoryObj.items.push(endpointObj);

                    logger.ready(`${chalk.green(endpointPath)} ${chalk.dim('(')}${chalk.cyan(category)}${chalk.dim(')')}`);
                }
            } catch (error) {
                logger.error(`Failed to load module ${itemPath}: ${error.message}`);
            }
        }
    });

    return endpoints;
}

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '/pages/index.html'));
});

logger.info('Loading API endpoints...');
const allEndpoints = loadEndpointsFromDirectory('api');
console.log('');
logger.ready(`Loaded ${allEndpoints.reduce((total, category) => total + category.items.length, 0)} endpoints`);

app.get('/endpoints', (req, res) => {
    const totalEndpoints = allEndpoints.reduce((total, category) => {
        return total + category.items.length;
    }, 0);
    res.json({
        status: true,
        totalfitur: totalEndpoints,
        endpoints: allEndpoints
    });
});

app.get('/set', (req, res) => {
    res.json({
        status: true,
        ...set
    });
});

app.use((req, res, next) => {
    logger.info(`404: ${req.method} ${req.path}`);
    res.status(404).sendFile(path.join(__dirname, 'docs/err/404.html'));
});

app.use((err, req, res, next) => {
    logger.error(`500: ${err.message}`);
    res.status(500).sendFile(path.join(__dirname, 'docs/err/500.html'));
});

if (!isVercel && require.main === module) {
    app.listen(PORT, () => {
        console.log('');
        logger.ready(`Server started successfully`);
        logger.info(`Local:   ${chalk.cyan(`http://localhost:${PORT}`)}`);

        try {
            const { networkInterfaces } = require('os');
            const nets = networkInterfaces();
            const results = {};

            for (const name of Object.keys(nets)) {
                for (const net of nets[name]) {
                    if (net.family === 'IPv4' && !net.internal) {
                        if (!results[name]) {
                            results[name] = [];
                        }
                        results[name].push(net.address);
                    }
                }
            }

            for (const [, addresses] of Object.entries(results)) {
                for (const addr of addresses) {
                    logger.info(`Network: ${chalk.cyan(`http://${addr}:${PORT}`)}`);
                }
            }
        } catch (error) {
            logger.warn(`Cannot detect network interfaces: ${error.message}`);
        }

        logger.info(`${chalk.dim('Ready for connections')}`);
    });
}

module.exports = app;
