import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { PlansService } from './plans.service';
import { TenantQuotasService } from './services/tenant-quotas.service';
import { ExchangeRateService } from './services/exchange-rate.service';
import { CreatePlanDto } from './dto/create-plan.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';
import { QueryPlanDto } from './dto/query-plan.dto';
import { UpdateExchangeConfigDto } from './dto/update-exchange-config.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Public } from '../auth/decorators/public.decorator';
import {
  assertPlatformSuperAdmin,
  isPlatformSuperAdmin,
} from '../../common/utils/tenant-scope.util';

/**
 * Controlador de Planes de Suscripción y consulta de cuota activa.
 * Incluye catálogo público sin autenticación en `GET /plans/public` para la landing page web.
 * Permite consultar y configurar la tasa de cambio USD y política de redondeo.
 */
@Controller('plans')
@UseGuards(JwtAuthGuard)
export class PlansController {
  constructor(
    private readonly plansService: PlansService,
    private readonly tenantQuotasService: TenantQuotasService,
    private readonly exchangeRateService: ExchangeRateService,
  ) {}

  @Public()
  @Get('public')
  getPublicCatalog() {
    return this.plansService.findAllPublic();
  }

  @Public()
  @Get('exchange-rate')
  getExchangeRate() {
    return this.exchangeRateService.getConfig();
  }

  @Patch('exchange-rate')
  updateExchangeRate(
    @Body() dto: UpdateExchangeConfigDto,
    @GetUser() user: any,
  ) {
    assertPlatformSuperAdmin(user);
    return this.exchangeRateService.updateConfig(dto, user.id);
  }

  @Get('my-quota')
  async getMyQuota(
    @GetUser() user: any,
    @Query('companyId') queryCompanyId?: string,
  ) {
    const superAdmin = isPlatformSuperAdmin(user);
    const targetCompanyId =
      superAdmin && queryCompanyId
        ? Number(queryCompanyId)
        : user?.companyId
          ? Number(user.companyId)
          : null;

    if (!targetCompanyId) {
      if (superAdmin) {
        return {
          isSuperAdmin: true,
          companyId: null,
          plan: { id: 0, name: 'Super Admin Global', slug: 'superadmin', badgeColor: 'error' },
          useCustomLimits: false,
          users: { current: 0, max: null, unlimited: true, percentage: 0 },
          pages: { current: 0, max: null, unlimited: true, percentage: 0 },
          documents: { current: 0, max: null, unlimited: true, percentage: 0 },
          storageMb: { current: 0, max: null, unlimited: true, percentage: 0, currentBytes: 0 },
          aiQueries: { current: 0, max: null, unlimited: true, percentage: 0, period: '', tokensUsed: 0, aiDocumentsProcessed: 0 },
          totalPagesUploaded: 0,
          totalDocumentsProcessed: 0,
          processingBilling: {
            period: '',
            processedCount: 0,
            unitPriceArs: 0,
            additionalCostArs: 0,
          },
          activeDocumentsCount: 0,
          activeFtpDevicesCount: 0,
          channels: {
            enabledModules: [],
            whatsapp: { enabledInPlan: false, configured: false, active: false },
            email: { enabledInPlan: false, configured: false, active: false },
            telegram: { enabledInPlan: false, configured: false, active: false },
          },
        };
      }
      throw new BadRequestException('El usuario no posee una compañía asociada');
    }

    return this.tenantQuotasService.getCompanyQuotaSummary(targetCompanyId);
  }

  @Post()
  create(@Body() dto: CreatePlanDto, @GetUser() user: any) {
    assertPlatformSuperAdmin(user);
    return this.plansService.create(dto, user.id);
  }

  @Get()
  findAll(@Query() query: QueryPlanDto, @GetUser() user: any) {
    assertPlatformSuperAdmin(user);
    return this.plansService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number, @GetUser() user: any) {
    assertPlatformSuperAdmin(user);
    return this.plansService.findById(id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePlanDto,
    @GetUser() user: any,
  ) {
    assertPlatformSuperAdmin(user);
    return this.plansService.update(id, dto, user.id);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @GetUser() user: any) {
    assertPlatformSuperAdmin(user);
    return this.plansService.remove(id, user.id);
  }
}
