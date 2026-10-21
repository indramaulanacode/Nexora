#!/usr/bin/env node
// Fails loudly instead of passing vacuously when a test tier has not been implemented yet.
// The project spec forbids reporting tests as passed unless they actually ran.
const [, , label = 'this test tier', phase = 'a later phase'] = process.argv;

console.error(`[nexora] ${label} is not implemented yet.`);
console.error(`[nexora] It belongs to ${phase} and will run once that phase exists.`);
process.exit(1);
