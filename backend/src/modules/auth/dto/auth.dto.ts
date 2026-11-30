import { IsBoolean, IsEmail, IsOptional, IsString, MinLength } from "class-validator";

export class LoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(6)
  senha!: string;
}

export class RegisterPatientDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(6)
  senha!: string;

  @IsString()
  @MinLength(2)
  name!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsString()
  clinicSlug!: string;

  @IsBoolean()
  consent!: boolean;
}

export class RefreshDto {
  @IsString()
  refreshToken!: string;
}

export class ForgotPasswordDto {
  @IsEmail({}, { message: "E-mail inválido" })
  email!: string;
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
