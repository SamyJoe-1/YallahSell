"use client";

import { CountryForm } from "../CountryForm";

/**
 * Add a country — a page, not a dialog. Identity only: name, ISO code,
 * artwork. Currency and fees are set afterwards on their own screens.
 */
export default function CreateCountryPage() {
  return <CountryForm />;
}
