/**
 * Cold Orders — the company's own ("YallahSell Merchants") accounts' orders.
 *
 * Deliberately NOT a copy of the orders queue: the same page, mounted one segment
 * deeper. `useOrdersScope()` reads the route and the API gets `cold: true`, which
 * flips the partition from "everyone except the in-house accounts" to "only them".
 * Every fix to /orders is a fix here.
 */
export { default } from "../page";
