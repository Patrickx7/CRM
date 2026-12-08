// ─────────────────────────────────────────────────────────────────────────────
// Política de senha forte — usada pelo client (checklist em tempo real na
// tela de definição de senha) e pelo server (validação antes de gravar).
// Manter as duas pontas em sincronia é o motivo deste arquivo viver em shared/.
// ─────────────────────────────────────────────────────────────────────────────

export type PasswordRule = {
  id: string;
  label: string;
  test: (password: string) => boolean;
};

export const PASSWORD_RULES: PasswordRule[] = [
  {
    id: "min-length",
    label: "Mínimo de 8 caracteres",
    test: (p) => p.length >= 8,
  },
  {
    id: "uppercase",
    label: "Pelo menos 1 letra maiúscula",
    test: (p) => /[A-Z]/.test(p),
  },
  {
    id: "lowercase",
    label: "Pelo menos 1 letra minúscula",
    test: (p) => /[a-z]/.test(p),
  },
  {
    id: "number",
    label: "Pelo menos 1 número",
    test: (p) => /[0-9]/.test(p),
  },
  {
    id: "special",
    label: "Pelo menos 1 caractere especial (ex.: !@#$%&*)",
    test: (p) => /[^A-Za-z0-9]/.test(p),
  },
];

/** Retorna true se a senha cumpre TODAS as regras da política. */
export function isStrongPassword(password: string): boolean {
  return PASSWORD_RULES.every((rule) => rule.test(password));
}

export const PASSWORD_POLICY_MESSAGE =
  "A senha deve ter no mínimo 8 caracteres, com pelo menos 1 letra maiúscula, 1 minúscula, 1 número e 1 caractere especial.";
