/**
 * Import this FIRST in an end-to-end script. A test database is not enough: with
 * the shared Redis, fixtures end up in the real app's cache (a fake "YallahSell
 * Merchants" id once emptied the Cold lists for days). Tests get database 15.
 */
import 'dotenv/config';

const url = new URL(process.env.REDIS_URL || 'redis://localhost:6379');
url.pathname = '/15';
process.env.REDIS_URL = url.toString();
