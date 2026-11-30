import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { CompaniesService } from './companies.service';
import { UsersService } from '../users/users.service';
import { CreateCompanyDto } from './dto/create-company.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';
import { UpdateMyCompanyProfileDto } from './dto/update-my-company-profile.dto';
import { QueryCompanyDto } from './dto/query-company.dto';
import { CreateUserDto } from '../users/dto/create-user.dto';
import { CompanyStatus } from './company.model';
import {
  assertPlatformSuperAdmin,
  isPlatformSuperAdmin,
  requireTenantCompanyId,
} from '../../common/utils/tenant-scope.util';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';

/**
 * Controlador de gestión de Compañías (Tenants).
 * Acceso global de Super Administrador + autogestión de Datos de la Empresa para administradores del tenant.
 */
@Controller('companies')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class CompaniesController {
  constructor(
    private readonly companiesService: CompaniesService,
    private readonly usersService: UsersService,
  ) {}

  private assertTenantProfileAccess(user: any): number {
    if (isPlatformSuperAdmin(user)) {
      throw new ForbiddenException(
        'El Super Administrador de plataforma no posee perfil operativo de empresa.',
      );
    }
    return requireTenantCompanyId(user);
  }

  @Get('my-profile')
  @RequirePermission('VIEW_COMPANY_PROFILE', 'MANAGE_COMPANY_PROFILE')
  getMyProfile(@GetUser() user: any) {
    const companyId = this.assertTenantProfileAccess(user);
    return this.companiesService.getMyProfile(companyId);
  }

  @Patch('my-profile')
  @RequirePermission('MANAGE_COMPANY_PROFILE')
  updateMyProfile(
    @Body() dto: UpdateMyCompanyProfileDto,
    @GetUser() user: any,
  ) {
    const companyId = this.assertTenantProfileAccess(user);
    return this.companiesService.updateMyProfile(companyId, dto, user.id);
  }

  @Put('my-profile')
  @RequirePermission('MANAGE_COMPANY_PROFILE')
  updateMyProfilePut(
    @Body() dto: UpdateMyCompanyProfileDto,
    @GetUser() user: any,
  ) {
    const companyId = this.assertTenantProfileAccess(user);
    return this.companiesService.updateMyProfile(companyId, dto, user.id);
  }

  @Post('my-profile/reclassify')
  @RequirePermission('MANAGE_COMPANY_PROFILE')
  reclassifyMyCompanyDocuments(@GetUser() user: any) {
    const companyId = this.assertTenantProfileAccess(user);
    return this.companiesService.reclassifyDocumentsForCompany(companyId);
  }

  @Post()
  create(
    @Body() createCompanyDto: CreateCompanyDto,
    @GetUser() user: any,
  ) {
    assertPlatformSuperAdmin(
      user,
      'Acceso denegado: El módulo de compañías está reservado exclusivamente para el Super Administrador de la plataforma.',
    );
    return this.companiesService.create(createCompanyDto, user.id);
  }

  @Get()
  findAll(@Query() query: QueryCompanyDto, @GetUser() user: any) {
    assertPlatformSuperAdmin(user);
    return this.companiesService.findAll(query);
  }

  @Get('slug/:slug')
  findBySlug(@Param('slug') slug: string, @GetUser() user: any) {
    assertPlatformSuperAdmin(user);
    return this.companiesService.findBySlug(slug);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number, @GetUser() user: any) {
    assertPlatformSuperAdmin(user);
    return this.companiesService.findById(id);
  }

  @Get(':id/users')
  getCompanyUsers(
    @Param('id', ParseIntPipe) id: number,
    @GetUser() user: any,
  ) {
    assertPlatformSuperAdmin(user);
    return this.usersService.findAll(id);
  }

  @Post(':id/users')
  createCompanyUser(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateUserDto,
    @GetUser() user: any,
  ) {
    assertPlatformSuperAdmin(user);
    return this.usersService.create(dto, user.id, id);
  }

  @Patch(':id/status')
  changeStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body('status') status: CompanyStatus,
    @GetUser() user: any,
  ) {
    assertPlatformSuperAdmin(user);
    return this.companiesService.changeStatus(id, status, user.id);
  }

  @Put(':id/status')
  changeStatusPut(
    @Param('id', ParseIntPipe) id: number,
    @Body('status') status: CompanyStatus,
    @GetUser() user: any,
  ) {
    assertPlatformSuperAdmin(user);
    return this.companiesService.changeStatus(id, status, user.id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateCompanyDto: UpdateCompanyDto,
    @GetUser() user: any,
  ) {
    assertPlatformSuperAdmin(user);
    return this.companiesService.update(id, updateCompanyDto, user.id);
  }

  @Put(':id')
  updatePut(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateCompanyDto: UpdateCompanyDto,
    @GetUser() user: any,
  ) {
    assertPlatformSuperAdmin(user);
    return this.companiesService.update(id, updateCompanyDto, user.id);
  }

  @Delete(':id')
  remove(
    @Param('id', ParseIntPipe) id: number,
    @GetUser() user: any,
  ) {
    assertPlatformSuperAdmin(user);
    return this.companiesService.remove(id, user.id);
  }
}
