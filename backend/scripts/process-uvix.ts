import dotenv from 'dotenv';
import { processStockData } from '../src/signals';

dotenv.config();

await processStockData('UVIX', '2h');
await processStockData('UVIX', '4h');
console.log('UVIX 2h/4h signals processed');