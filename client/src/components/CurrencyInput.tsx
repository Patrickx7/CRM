import { useState, useEffect, forwardRef } from "react";
import { Input } from "@/components/ui/input";

/**
 * Input com máscara de moeda BRL em tempo real.
 *
 * Internamente, o valor é armazenado como string decimal ("1234.56").
 * O usuário vê e digita em formato BR: "R$ 1.234,56".
 *
 * O fluxo é "cents-based": cada dígito digitado é tratado como centavo.
 * Ex: o usuário digita "12345" → exibe "R$ 123,45"
 *      digita mais um "6"     → "R$ 1.234,56"
 */

type CurrencyInputProps = {
  value: string; // string decimal, ex: "1234.56" ou ""
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  id?: string;
};

const fmt = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatBRL(decimalString: string): string {
  if (!decimalString) return "";
  const n = parseFloat(decimalString);
  if (!Number.isFinite(n)) return "";
  return fmt.format(n);
}

function digitsToDecimal(digits: string): string {
  // "12345" → "123.45"
  if (!digits) return "";
  const cents = parseInt(digits, 10);
  if (!Number.isFinite(cents)) return "";
  return (cents / 100).toFixed(2);
}

export const CurrencyInput = forwardRef<HTMLInputElement, CurrencyInputProps>(
  function CurrencyInput({ value, onChange, placeholder, className, id }, ref) {
    const [display, setDisplay] = useState<string>(formatBRL(value));

    // Sincroniza o display quando o value externo muda
    useEffect(() => {
      setDisplay(formatBRL(value));
    }, [value]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value;
      const digits = raw.replace(/\D/g, "").slice(0, 13); // limite generoso
      if (!digits) {
        setDisplay("");
        onChange("");
        return;
      }
      const decimal = digitsToDecimal(digits);
      setDisplay(formatBRL(decimal));
      onChange(decimal);
    };

    return (
      <Input
        ref={ref}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={display}
        onChange={handleChange}
        placeholder={placeholder ?? "R$ 0,00"}
        className={className}
      />
    );
  },
);
