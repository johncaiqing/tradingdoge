import dotenv from 'dotenv';
import { processStockData } from '../src/signals';

dotenv.config();

await processStockData('GLD', '4h');
console.log('GLD 4h signals processed');