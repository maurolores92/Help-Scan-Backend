import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { MonitorBridgeGuard } from './guards/monitor-bridge.guard';
import { BlockIpBridgeDto } from './dto/block-ip-bridge.dto';
import { SecurityIpBlockBridgeService } from './services/security-ip-block-bridge.service';

/** Bloqueo de IPs desde HelpCopies Monitor. Solo accesible con `x-monitor-key`. */
@Controller('security/ip-blocks')
@Public()
@UseGuards(MonitorBridgeGuard)
@Throttle({ default: { limit: 60, ttl: 60000 } })
export class SecurityIpBlockBridgeController {
  constructor(
    private readonly ipBlockBridgeService: SecurityIpBlockBridgeService,
  ) {}

  @Get()
  listBlocks() {
    return this.ipBlockBridgeService.listBlocks();
  }

  @Post()
  blockIp(@Body() dto: BlockIpBridgeDto) {
    return this.ipBlockBridgeService.blockIp(dto);
  }

  @Delete(':ipAddress')
  unblockIp(@Param('ipAddress') ipAddress: string) {
    return this.ipBlockBridgeService.unblockIp(ipAddress);
  }
}
