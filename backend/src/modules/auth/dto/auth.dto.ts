import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";

export class LoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(6)
  senha!: string;

  /** Clínica de onde a pessoa entrou (link da clínica); vira a clínica ativa. */
  @IsOptional()
  @IsString()
  clinicSlug?: string;
}

export class RegisterPatientDto {
  @IsEmail({}, { message: "E-mail inválido" })
  email!: string;

  @IsString()
  @MinLength(8, { message: "A senha precisa ter pelo menos 8 caracteres" })
  @MaxLength(72)
  senha!: string;

  /** Obrigatório só para conta nova; quem já tem conta entra com a senha. */
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/, { message: "CPF inválido" })
  cpf?: string;

  @IsOptional()
  @IsDateString({}, { message: "Data de nascimento inválida" })
  birthDate?: string;

  @IsString()
  clinicSlug!: string;

  @IsBoolean()
  consent!: boolean;
}

export class RefreshDto {
  @IsString()
  refreshToken!: string;

  /** Mantém a clínica escolhida no seletor ao renovar a sessão. */
  @IsOptional()
  @IsString()
  clinicId?: string;
}

export class SwitchClinicDto {
  @IsString()
  clinicId!: string;
}

export class ForgotPasswordDto {
  @IsEmail({}, { message: "E-mail inválido" })
  email!: string;
}

export class TokenDto {
  @IsString()
  token!: string;
}

export class ResetPasswordDto {
  @IsString()
  token!: string;

  @IsString()
  @MinLength(8, { message: "A senha precisa ter pelo menos 8 caracteres" })
  senha!: string;
}

export class ChangePasswordDto {
  @IsString()
  senhaAtual!: string;

  @IsString()
  @MinLength(8, { message: "A nova senha precisa ter pelo menos 8 caracteres" })
  novaSenha!: string;
}
