import { z } from "zod";

export const registerSchema = z.object({
  name: z.string().min(2, "Ім’я повинно містити щонайменше 2 символи"),
  email: z.email("Некоректний email"),
  password: z.string().min(6, "Пароль повинен містити щонайменше 6 символів"),
});

export const loginSchema = z.object({
  email: z.email("Некоректний email"),
  password: z.string().min(6, "Пароль повинен містити щонайменше 6 символів"),
});
