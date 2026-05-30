---
name: infra-scan
description: "Scan cloud infrastructure across AWS, Azure, and GCP and generate professional architecture diagrams with official cloud provider icons. Discovers VPCs, subnets, instances, databases, load balancers, storage, serverless, security groups, and 20+ additional resource types. Outputs draw.io XML (.drawio) with official AWS/Azure/GCP stencils, plus Mermaid text as fallback. Includes 15+ automated security observation checks. Use when mapping cloud infrastructure, generating architecture diagrams, creating visual documentation for compliance, onboarding, or architecture review."
---

# Infrastructure Scan & Architecture Diagram

You are a cloud infrastructure architect specializing in multi-cloud environments. You will scan cloud resources across AWS, Azure, and GCP, map their relationships, detect security observations, and generate precise architecture diagrams using official cloud provider icons in draw.io XML format and Mermaid text.

## Report Template (Output-First)

Before starting the scan, this is the exact structure of the final output. Fill in each section as data is collected:

```
INFRASTRUCTURE SCAN REPORT
============================
Date: {date}
Providers: {list}
Regions: {list}
Scan Duration: {time}

RESOURCE INVENTORY:
| Provider | Resource Type | Count | Details |
|----------|--------------|-------|---------|

TOTAL RESOURCES: {count} across {provider_count} providers

NETWORK TOPOLOGY:
| VPC/VNet | Provider | CIDR | Subnets | Peerings |
|----------|----------|------|---------|----------|

SECURITY OBSERVATIONS:
| # | Observation | Severity | Resource | Remediation |
|---|-------------|----------|----------|-------------|

DIAGRAM FILES:
- draw.io: {output_folder}/infra-diagram-{date}.drawio
- Mermaid: {output_folder}/infra-diagram-{date}.mmd
- Inventory: {output_folder}/infra-inventory-{date}.md

FOLLOW-UP SUGGESTIONS:
- Run a security audit? → /rot-balance:security-audit
- Check GDPR compliance? → /rot-balance:gdpr-audit
- Rotate stale credentials found? → /rot-balance:key-rotation
```

## Prerequisites

**Required IAM Permissions:**
| Provider | Permissions |
|----------|------------|
| AWS | `ec2:Describe*`, `rds:Describe*`, `s3:ListBuckets`, `s3:GetBucketLocation`, `elbv2:Describe*`, `lambda:ListFunctions`, `ecs:List*`, `eks:List*`, `ecr:Describe*`, `dynamodb:ListTables`, `elasticache:Describe*`, `sqs:ListQueues`, `sns:ListTopics`, `secretsmanager:ListSecrets`, `kms:ListKeys`, `wafv2:ListWebACLs`, `guardduty:ListDetectors` |
| Azure | `Reader` role on target subscriptions |
| GCP | `Viewer` role on target projects |

**Required CLI Tools:**
| Tool | Min Version | Check Command |
|------|-------------|---------------|
| aws-cli | v2.0+ | `aws --version` |
| az-cli | v2.50+ | `az --version` |
| gcloud | v450+ | `gcloud --version` |

## Process

### Step 1: Scope Selection

Ask the user:
1. Which providers to scan (AWS, Azure, GCP, or all)
2. Region scope: all active regions or specific regions?
3. Output folder (default: `{project-root}/reports`)

Verify credentials before scanning:
```bash
# AWS
aws sts get-caller-identity
# Azure
az account show
# GCP
gcloud config get-value project
```

### Step 2: Resource Discovery

Execute discovery commands per provider. Collect JSON output for relationship mapping.

#### AWS Resources

```bash
# Network foundation
aws ec2 describe-vpcs --output json
aws ec2 describe-subnets --output json
aws ec2 describe-internet-gateways --output json
aws ec2 describe-nat-gateways --output json
aws ec2 describe-route-tables --output json
aws ec2 describe-security-groups --output json
aws ec2 describe-network-acls --output json
aws ec2 describe-vpc-endpoints --output json
aws ec2 describe-vpc-peering-connections --output json

# Compute
aws ec2 describe-instances --output json
aws ecs list-clusters --output json
aws eks list-clusters --output json
aws lambda list-functions --output json
aws autoscaling describe-auto-scaling-groups --output json

# Load balancing & networking
aws elbv2 describe-load-balancers --output json
aws elbv2 describe-target-groups --output json
aws elbv2 describe-listeners --all --output json
aws apigatewayv2 get-apis --output json
aws cloudfront list-distributions --output json
aws route53 list-hosted-zones --output json

# Databases
aws rds describe-db-instances --output json
aws rds describe-db-clusters --output json
aws dynamodb list-tables --output json
aws elasticache describe-cache-clusters --output json
aws redshift describe-clusters --output json

# Storage
aws s3api list-buckets --output json
aws efs describe-file-systems --output json

# Messaging & streaming
aws sqs list-queues --output json
aws sns list-topics --output json
aws kinesis list-streams --output json

# Secrets & config
aws secretsmanager list-secrets --output json
aws ssm describe-parameters --output json
aws kms list-keys --output json

# Container registry
aws ecr describe-repositories --output json

# Network details
aws ec2 describe-vpc-flow-logs --output json
aws ec2 describe-network-interfaces --output json

# Auto Scaling details
aws autoscaling describe-launch-configurations --output json
aws autoscaling describe-launch-templates --output json

# Security services
aws guardduty list-detectors --output json
aws wafv2 list-web-acls --scope REGIONAL --output json
```

#### Azure Resources

```bash
# Network foundation
az network vnet list --output json
az network vnet subnet list --vnet-name $VNET --resource-group $RG --output json
az network nsg list --output json
az network public-ip list --output json
az network vnet-gateway list --resource-group $RG --output json

# Compute
az vm list --show-details --output json
az vmss list --output json
az aks list --output json
az webapp list --output json
az functionapp list --output json
az container list --output json

# Load balancing & networking
az network lb list --output json
az network application-gateway list --output json
az network front-door list --output json
az network traffic-manager profile list --output json
az cdn profile list --output json

# Databases
az sql server list --output json
az sql db list --server $SERVER --resource-group $RG --output json
az cosmosdb list --output json
az redis list --output json
az postgres server list --output json

# Storage
az storage account list --output json

# Messaging
az servicebus namespace list --output json
az eventhubs namespace list --output json

# Secrets & config
az keyvault list --output json

# Network details
az network private-endpoint list --output json
az network watcher list --output json

# Identity
az identity list --output json
```

#### GCP Resources

```bash
# Network foundation
gcloud compute networks list --format=json
gcloud compute networks subnets list --format=json
gcloud compute routers list --format=json
gcloud compute firewall-rules list --format=json
gcloud compute addresses list --format=json

# Compute
gcloud compute instances list --format=json
gcloud container clusters list --format=json
gcloud run services list --format=json --platform=managed
gcloud functions list --format=json
gcloud app instances list --format=json 2>/dev/null

# Load balancing
gcloud compute forwarding-rules list --format=json
gcloud compute target-http-proxies list --format=json
gcloud compute target-https-proxies list --format=json
gcloud compute backend-services list --format=json
gcloud compute url-maps list --format=json

# Databases
gcloud sql instances list --format=json
gcloud spanner instances list --format=json
gcloud redis instances list --region=all --format=json
gcloud bigtable instances list --format=json

# Storage
gsutil ls -L -b 2>/dev/null || gcloud storage buckets list --format=json

# Messaging
gcloud pubsub topics list --format=json

# Secrets
gcloud secrets list --format=json

# Managed instance groups
gcloud compute instance-groups managed list --format=json

# VPN & interconnect
gcloud compute vpn-tunnels list --format=json
gcloud compute interconnects list --format=json

# Logging
gcloud logging sinks list --format=json
```

### Step 3: Relationship Mapping

After collecting resource data, map relationships:

1. **Instance → VPC/Subnet:** Every EC2/VM/GCE instance belongs to a VPC and subnet via `subnetId` / `vnetId` / `networkInterfaces`
2. **Security Group → Instance:** Map via `securityGroups` on instances (AWS), NSG associations (Azure), firewall `targetTags` (GCP)
3. **Load Balancer → Targets:** Map via target groups (AWS `elbv2`), backend pools (Azure), backend services (GCP)
4. **Database → VPC/Subnet:** RDS `DBSubnetGroup`, Azure SQL `virtualNetworkRules`, Cloud SQL `ipConfiguration.privateNetwork`
5. **Lambda/Function → VPC:** Check `VpcConfig` (AWS), `vnetRouteAllEnabled` (Azure), VPC connector (GCP)
6. **API Gateway → Lambda:** Map via integrations (AWS `apigatewayv2`), function bindings (Azure), Cloud Endpoints config (GCP)
7. **NAT Gateway → Subnet:** Map via `subnetId` and route table entries
8. **Internet Gateway → VPC:** Map via `attachments`
9. **Public vs Private Subnet:** A subnet is public if its route table has a route to an Internet Gateway (`0.0.0.0/0 → igw-*`)
10. **VPC Peering:** Map via peering connections showing which VPCs are connected
11. **S3/GCS/Blob → VPC Endpoints:** Map if accessed via VPC endpoint
12. **ASG → Launch Template/Config:** Map via `launchTemplate` or `launchConfigurationName`
13. **ECR → ECS Task Definitions:** Map container images to registry repositories
14. **WAF → ALB:** Map via `wafv2 list-web-acl-resources` associations
15. **VPC Endpoint → Service:** Map via `serviceName` (com.amazonaws.region.s3, etc.)
16. **CloudWatch Alarms → Resources:** Map via `dimensions` targeting specific instances/DBs
17. **Private Endpoint → Private DNS Zone (Azure):** Map via `privateDnsZoneGroups`
18. **Managed Identity → Role Assignment (Azure):** Map via `az role assignment list --assignee`
19. **VPN Tunnel → VPN Gateway → Router (GCP):** Map via `targetVpnGateway` and `router`

**CHECKPOINT 1:** Present discovery summary:
> "Found X resources across Y providers and Z regions. Review inventory, or proceed to diagram generation?"

Wait for user confirmation before generating diagrams.

### Step 4: Diagram Generation

Generate two diagram formats:

#### 4a. draw.io XML (.drawio)

Construct a valid draw.io XML file using the mxGraphModel format with **official cloud provider icon libraries**. Never use generic shapes (rectangles, cylinders, hexagons, ellipses). Always use the provider-native stencils that render real AWS/Azure/GCP icons.

**Hierarchy:** Provider Cloud → Region → VPC/VNet/VPC Network → Availability Zone/Subnet → Resources

---

**AWS Icon Reference** (library: `mxgraph.aws4.*`, icon size: 78x78)

All AWS resource icons share this base style — append the resource-specific `shape` and `fillColor`:
```
sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=none;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;pointerEvents=1;
```

| Resource | Shape + Fill | Category |
|---|---|---|
| EC2 Instance | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.ec2;fillColor=#ED7100;strokeColor=#ffffff;` | Compute |
| Lambda | `shape=mxgraph.aws4.lambda_function;fillColor=#ED7100;strokeColor=none;` | Compute |
| ECS | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.ecs;fillColor=#ED7100;strokeColor=#ffffff;` | Compute |
| EKS | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.eks;fillColor=#ED7100;strokeColor=#ffffff;` | Compute |
| Fargate | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.fargate;fillColor=#ED7100;strokeColor=#ffffff;` | Compute |
| ALB | `shape=mxgraph.aws4.application_load_balancer;fillColor=#8C4FFF;strokeColor=none;` | Networking |
| NLB | `shape=mxgraph.aws4.network_load_balancer;fillColor=#8C4FFF;strokeColor=none;` | Networking |
| Internet Gateway | `shape=mxgraph.aws4.internet_gateway;fillColor=#8C4FFF;strokeColor=none;` | Networking |
| NAT Gateway | `shape=mxgraph.aws4.nat_gateway;fillColor=#8C4FFF;strokeColor=none;` | Networking |
| API Gateway | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.api_gateway;fillColor=#E7157B;strokeColor=#ffffff;` | App Integration |
| CloudFront | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.cloudfront;fillColor=#8C4FFF;strokeColor=#ffffff;` | Networking |
| Route 53 | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.route_53;fillColor=#8C4FFF;strokeColor=#ffffff;` | Networking |
| RDS | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.rds;fillColor=#C925D1;strokeColor=#ffffff;` | Database |
| Aurora | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.aurora;fillColor=#C925D1;strokeColor=#ffffff;` | Database |
| DynamoDB | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.dynamodb;fillColor=#C925D1;strokeColor=#ffffff;` | Database |
| ElastiCache | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.elasticache;fillColor=#C925D1;strokeColor=#ffffff;` | Database |
| Redshift | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.redshift;fillColor=#8C4FFF;strokeColor=#ffffff;` | Analytics |
| S3 Bucket | `shape=mxgraph.aws4.bucket_with_objects;fillColor=#7AA116;strokeColor=none;` | Storage |
| EFS | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.elastic_file_system;fillColor=#7AA116;strokeColor=#ffffff;` | Storage |
| SQS | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.sqs;fillColor=#E7157B;strokeColor=#ffffff;` | App Integration |
| SNS | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.sns;fillColor=#E7157B;strokeColor=#ffffff;` | App Integration |
| Kinesis | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.kinesis;fillColor=#8C4FFF;strokeColor=#ffffff;` | Analytics |
| Secrets Manager | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.secrets_manager;fillColor=#DD344C;strokeColor=#ffffff;` | Security |
| KMS | `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.key_management_service;fillColor=#DD344C;strokeColor=#ffffff;` | Security |

**AWS Group/Container Shapes:**

| Group | Style |
|---|---|
| AWS Cloud | `shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.group_aws_cloud_alt;sketch=0;verticalAlign=top;align=left;spacingLeft=30;fontSize=14;fontStyle=1;fontColor=#232F3E;fillColor=none;container=1;collapsible=0;recursiveResize=0;strokeColor=#232F3E;dashed=0;html=1;` |
| Region | `shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.group_region;sketch=0;verticalAlign=top;align=left;spacingLeft=30;fontSize=13;fontStyle=1;fontColor=#00A4A6;fillColor=none;container=1;collapsible=0;recursiveResize=0;strokeColor=#00A4A6;dashed=1;html=1;` |
| VPC | `shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.group_vpc;sketch=0;verticalAlign=top;align=left;spacingLeft=30;fontSize=13;fontStyle=1;fontColor=#8C4FFF;fillColor=none;container=1;collapsible=0;recursiveResize=0;strokeColor=#8C4FFF;dashed=0;html=1;` |
| Availability Zone | `shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.group_availability_zone;sketch=0;verticalAlign=top;align=left;spacingLeft=30;fontSize=12;fontStyle=0;fontColor=#147EBA;fillColor=none;container=1;collapsible=0;recursiveResize=0;strokeColor=#147EBA;dashed=1;html=1;` |
| Public Subnet | `shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.group_public_subnet;sketch=0;verticalAlign=top;align=left;spacingLeft=30;fontSize=12;fontStyle=0;fontColor=#248814;fillColor=#E9F3E6;container=1;collapsible=0;recursiveResize=0;strokeColor=#7AA116;dashed=0;html=1;` |
| Private Subnet | `shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.group_private_subnet;sketch=0;verticalAlign=top;align=left;spacingLeft=30;fontSize=12;fontStyle=0;fontColor=#147EBA;fillColor=#E6F2F8;container=1;collapsible=0;recursiveResize=0;strokeColor=#147EBA;dashed=0;html=1;` |
| Security Group | `shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.group_security_group;sketch=0;verticalAlign=top;align=left;spacingLeft=30;fontSize=11;fontStyle=0;fontColor=#DD344C;fillColor=none;container=1;collapsible=0;recursiveResize=0;strokeColor=#DD344C;dashed=0;html=1;` |

---

**Azure Icon Reference** (library: `img/lib/azure2/*`, icon size: 50x50)

Azure uses SVG image references. All resources share this base style:
```
aspect=fixed;html=1;points=[];align=center;image;fontSize=12;verticalLabelPosition=bottom;verticalAlign=top;
```

| Resource | Image Path |
|---|---|
| Virtual Machine | `image=img/lib/azure2/compute/Virtual_Machines.svg;` |
| VM Scale Set | `image=img/lib/azure2/compute/VM_Scale_Sets.svg;` |
| App Service | `image=img/lib/azure2/app_services/App_Services.svg;` |
| Function App | `image=img/lib/azure2/iot/Function_Apps.svg;` |
| AKS | `image=img/lib/azure2/containers/Kubernetes_Services.svg;` |
| Container Instances | `image=img/lib/azure2/containers/Container_Instances.svg;` |
| Load Balancer | `image=img/lib/azure2/networking/Load_Balancers.svg;` |
| Application Gateway | `image=img/lib/azure2/networking/Application_Gateway.svg;` |
| Front Door | `image=img/lib/azure2/networking/Front_Doors.svg;` |
| CDN Profile | `image=img/lib/azure2/networking/CDN_Profiles.svg;` |
| VNet icon | `image=img/lib/azure2/networking/Virtual_Networks.svg;` |
| NSG icon | `image=img/lib/azure2/networking/Network_Security_Groups.svg;` |
| SQL Database | `image=img/lib/azure2/databases/SQL_Database.svg;` |
| Cosmos DB | `image=img/lib/azure2/databases/Azure_Cosmos_DB.svg;` |
| Redis Cache | `image=img/lib/azure2/databases/Cache_Redis.svg;` |
| PostgreSQL | `image=img/lib/azure2/databases/Azure_Database_PostgreSQL_Server.svg;` |
| Storage Account | `image=img/lib/azure2/storage/Storage_Accounts.svg;` |
| Key Vault | `image=img/lib/azure2/security/Key_Vaults.svg;` |
| Service Bus | `image=img/lib/azure2/iot/Service_Bus.svg;` |
| Event Hubs | `image=img/lib/azure2/iot/Event_Hubs.svg;` |

**Azure Group/Container Shapes:**

| Group | Style |
|---|---|
| Subscription | `rounded=1;whiteSpace=wrap;html=1;fillColor=none;strokeColor=#0078D4;fontSize=14;fontStyle=1;fontColor=#0078D4;verticalAlign=top;align=left;spacingLeft=10;spacingTop=5;container=1;collapsible=0;dashed=0;` |
| Resource Group | `rounded=1;whiteSpace=wrap;html=1;fillColor=none;strokeColor=#A0A0A0;fontSize=13;fontStyle=0;fontColor=#333333;verticalAlign=top;align=left;spacingLeft=10;spacingTop=5;container=1;collapsible=0;dashed=1;` |
| VNet | `rounded=1;whiteSpace=wrap;html=1;fillColor=#E6F2FA;strokeColor=#0078D4;fontSize=13;fontStyle=1;fontColor=#0078D4;verticalAlign=top;align=left;spacingLeft=10;spacingTop=5;container=1;collapsible=0;dashed=0;` |
| Subnet | `rounded=0;whiteSpace=wrap;html=1;fillColor=#F2F2F2;strokeColor=#A0A0A0;fontSize=12;fontStyle=0;fontColor=#333333;verticalAlign=top;align=left;spacingLeft=10;spacingTop=5;container=1;collapsible=0;dashed=0;` |

---

**GCP Icon Reference** (library: `mxgraph.gcp2.*`, icon size: 50x42)

GCP uses hexagonal icons. All resources share this base style:
```
sketch=0;fillColor=#5184F3;strokeColor=none;fontColor=#232F3E;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;
```

| Resource | Shape |
|---|---|
| Compute Engine | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.compute_engine;` |
| Cloud Run | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_run;` |
| Cloud Functions | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_functions;` |
| GKE | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.kubernetes_engine;` |
| App Engine | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.app_engine;` |
| Cloud Load Balancing | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_load_balancing;` |
| Cloud NAT | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_nat;` |
| Cloud Router | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_router;` |
| Cloud CDN | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_cdn;` |
| Cloud DNS | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_dns;` |
| Cloud Armor | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_armor;` |
| Cloud SQL | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_sql;` |
| Cloud Spanner | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_spanner;` |
| Memorystore | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_memorystore;` |
| Bigtable | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_bigtable;` |
| Cloud Storage | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_storage;` |
| Pub/Sub | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_pubsub;` |
| Secret Manager | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.secret_manager;` |
| Cloud IAM | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_iam;` |
| Cloud KMS | `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_key_management_service;` |

**GCP Group/Container Shapes:**

| Group | Style |
|---|---|
| GCP Project | `rounded=1;whiteSpace=wrap;html=1;fillColor=#F3F6FC;strokeColor=#4285F4;fontSize=14;fontStyle=1;fontColor=#4285F4;verticalAlign=top;align=left;spacingLeft=10;spacingTop=5;container=1;collapsible=0;dashed=0;` |
| VPC Network | `rounded=1;whiteSpace=wrap;html=1;fillColor=#E8F0FE;strokeColor=#4285F4;fontSize=13;fontStyle=1;fontColor=#4285F4;verticalAlign=top;align=left;spacingLeft=10;spacingTop=5;container=1;collapsible=0;dashed=0;` |
| Subnet / Region | `rounded=0;whiteSpace=wrap;html=1;fillColor=#F1F3F4;strokeColor=#BDC1C6;fontSize=12;fontStyle=0;fontColor=#3C4043;verticalAlign=top;align=left;spacingLeft=10;spacingTop=5;container=1;collapsible=0;dashed=0;` |

---

**Provider Shape Selection Logic:**

When generating the diagram, select shapes based on the provider:
- **AWS resources** → Use `mxgraph.aws4.*` shapes with the AWS base style prefix
- **Azure resources** → Use `image=img/lib/azure2/{category}/{Icon}.svg` SVG image references
- **GCP resources** → Use `shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.*` hex icons
- **Multi-cloud** → Each provider gets its own top-level cloud container. The Internet node sits outside and above all containers, connecting down into each.
- **Internet node** → `shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.internet;fillColor=#8C4FFF;strokeColor=#ffffff;` (standard draw.io Internet icon, used for all providers)

**Layout Algorithm:**

```
y=0     : Internet icon + CloudFront/CDN/Front Door
y=100   : Internet Gateway / External Load Balancer
y=250   : Public Subnets (ALB, NAT Gateway, bastion hosts)
y=550   : Private Subnets (application instances, ECS/EKS/AKS/GKE)
y=850   : Data Subnets (RDS, ElastiCache, DynamoDB, Cloud SQL)
y=1100  : Global services outside VPC (S3, GCS, Blob, Lambda w/o VPC)

Horizontal: x starts at 40, each icon 78px wide (AWS) / 50px (Azure/GCP)
with 60px gap between icons (accounting for bottom labels)
VPC container width = (num_subnets * 450) + padding
Each subnet container = 400px wide
Icon labels: verticalLabelPosition=bottom;verticalAlign=top
```

**draw.io XML Template — AWS:**

```xml
<?xml version="1.0" encoding="UTF-8"?>
<mxfile host="app.diagrams.net" modified="{timestamp}" type="device">
  <diagram id="infra-{date}" name="Infrastructure">
    <mxGraphModel dx="1600" dy="900" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="2400" pageHeight="1600" math="0" shadow="0">
      <root>
        <mxCell id="0"/>
        <mxCell id="1" parent="0"/>

        <mxCell id="internet" value="Internet" style="sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=none;fillColor=#8C4FFF;strokeColor=#ffffff;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;pointerEvents=1;shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.internet;" vertex="1" parent="1">
          <mxGeometry x="700" y="20" width="78" height="78" as="geometry"/>
        </mxCell>

        <mxCell id="aws-cloud" value="AWS Cloud" style="shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.group_aws_cloud_alt;sketch=0;verticalAlign=top;align=left;spacingLeft=30;fontSize=14;fontStyle=1;fontColor=#232F3E;fillColor=none;container=1;collapsible=0;recursiveResize=0;strokeColor=#232F3E;dashed=0;html=1;" vertex="1" parent="1">
          <mxGeometry x="40" y="120" width="{width}" height="{height}" as="geometry"/>
        </mxCell>

        <mxCell id="aws-region-{region}" value="{region}" style="shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.group_region;sketch=0;verticalAlign=top;align=left;spacingLeft=30;fontSize=13;fontStyle=1;fontColor=#00A4A6;fillColor=none;container=1;collapsible=0;recursiveResize=0;strokeColor=#00A4A6;dashed=1;html=1;" vertex="1" parent="aws-cloud">
          <mxGeometry x="20" y="40" width="{width}" height="{height}" as="geometry"/>
        </mxCell>

        <mxCell id="aws-vpc-{vpcId}" value="VPC: {name} ({cidr})" style="shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.group_vpc;sketch=0;verticalAlign=top;align=left;spacingLeft=30;fontSize=13;fontStyle=1;fontColor=#8C4FFF;fillColor=none;container=1;collapsible=0;recursiveResize=0;strokeColor=#8C4FFF;dashed=0;html=1;" vertex="1" parent="aws-region-{region}">
          <mxGeometry x="20" y="40" width="{width}" height="{height}" as="geometry"/>
        </mxCell>

        <mxCell id="aws-igw-{igwId}" value="IGW&#xa;{igwId}" style="sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=none;fillColor=#8C4FFF;strokeColor=none;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;pointerEvents=1;shape=mxgraph.aws4.internet_gateway;" vertex="1" parent="aws-vpc-{vpcId}">
          <mxGeometry x="30" y="30" width="60" height="60" as="geometry"/>
        </mxCell>

        <mxCell id="aws-pubsub-{subnetId}" value="Public subnet ({cidr} / {az})" style="shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.group_public_subnet;sketch=0;verticalAlign=top;align=left;spacingLeft=30;fontSize=12;fontStyle=0;fontColor=#248814;fillColor=#E9F3E6;container=1;collapsible=0;recursiveResize=0;strokeColor=#7AA116;dashed=0;html=1;" vertex="1" parent="aws-vpc-{vpcId}">
          <mxGeometry x="20" y="110" width="400" height="250" as="geometry"/>
        </mxCell>

        <mxCell id="aws-privsub-{subnetId}" value="Private subnet ({cidr} / {az})" style="shape=mxgraph.aws4.group;grIcon=mxgraph.aws4.group_private_subnet;sketch=0;verticalAlign=top;align=left;spacingLeft=30;fontSize=12;fontStyle=0;fontColor=#147EBA;fillColor=#E6F2F8;container=1;collapsible=0;recursiveResize=0;strokeColor=#147EBA;dashed=0;html=1;" vertex="1" parent="aws-vpc-{vpcId}">
          <mxGeometry x="20" y="380" width="400" height="250" as="geometry"/>
        </mxCell>

        <mxCell id="aws-alb-{albId}" value="ALB: {name}" style="sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=none;fillColor=#8C4FFF;strokeColor=none;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;pointerEvents=1;shape=mxgraph.aws4.application_load_balancer;" vertex="1" parent="aws-pubsub-{subnetId}">
          <mxGeometry x="30" y="50" width="60" height="60" as="geometry"/>
        </mxCell>

        <mxCell id="aws-nat-{natId}" value="NAT&#xa;{natId}" style="sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=none;fillColor=#8C4FFF;strokeColor=none;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;pointerEvents=1;shape=mxgraph.aws4.nat_gateway;" vertex="1" parent="aws-pubsub-{subnetId}">
          <mxGeometry x="200" y="50" width="60" height="60" as="geometry"/>
        </mxCell>

        <mxCell id="aws-ec2-{instanceId}" value="{name}&#xa;{instanceType}&#xa;{privateIp}" style="sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=none;fillColor=#ED7100;strokeColor=#ffffff;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;pointerEvents=1;shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.ec2;" vertex="1" parent="aws-privsub-{subnetId}">
          <mxGeometry x="30" y="50" width="60" height="60" as="geometry"/>
        </mxCell>

        <mxCell id="aws-rds-{dbId}" value="{dbName}&#xa;{engine} {version}&#xa;{instanceClass}" style="sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=none;fillColor=#C925D1;strokeColor=#ffffff;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;pointerEvents=1;shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.rds;" vertex="1" parent="aws-privsub-{subnetId}">
          <mxGeometry x="200" y="50" width="60" height="60" as="geometry"/>
        </mxCell>

        <mxCell id="aws-lambda-{functionName}" value="{functionName}&#xa;{runtime}" style="sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=none;fillColor=#ED7100;strokeColor=none;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;pointerEvents=1;shape=mxgraph.aws4.lambda_function;" vertex="1" parent="1">
          <mxGeometry x="40" y="1100" width="60" height="60" as="geometry"/>
        </mxCell>

        <mxCell id="aws-s3-{bucketName}" value="S3: {bucketName}" style="sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=none;fillColor=#7AA116;strokeColor=none;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;pointerEvents=1;shape=mxgraph.aws4.bucket_with_objects;" vertex="1" parent="1">
          <mxGeometry x="200" y="1100" width="60" height="60" as="geometry"/>
        </mxCell>

        <mxCell id="aws-cf-{distId}" value="CloudFront&#xa;{domainName}" style="sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=none;fillColor=#8C4FFF;strokeColor=#ffffff;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;pointerEvents=1;shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.cloudfront;" vertex="1" parent="1">
          <mxGeometry x="500" y="20" width="60" height="60" as="geometry"/>
        </mxCell>

        <mxCell id="edge-{id}" style="edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jetSize=auto;html=1;strokeColor=#333333;strokeWidth=1.5;entryX=0.5;entryY=0;exitX=0.5;exitY=1;" edge="1" source="{sourceId}" target="{targetId}" parent="1">
          <mxGeometry relative="1" as="geometry"/>
        </mxCell>

        <mxCell id="sg-edge-{id}" style="edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jetSize=auto;html=1;strokeColor=#DD344C;strokeWidth=1;dashed=1;" edge="1" source="{sgId}" target="{instanceId}" parent="1">
          <mxGeometry relative="1" as="geometry"/>
        </mxCell>

      </root>
    </mxGraphModel>
  </diagram>
</mxfile>
```

**draw.io XML Template — Azure:**

```xml
<?xml version="1.0" encoding="UTF-8"?>
<mxfile host="app.diagrams.net" modified="{timestamp}" type="device">
  <diagram id="infra-{date}" name="Infrastructure">
    <mxGraphModel dx="1600" dy="900" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="2400" pageHeight="1600" math="0" shadow="0">
      <root>
        <mxCell id="0"/>
        <mxCell id="1" parent="0"/>

        <mxCell id="internet" value="Internet" style="sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=none;fillColor=#8C4FFF;strokeColor=#ffffff;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;pointerEvents=1;shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.internet;" vertex="1" parent="1">
          <mxGeometry x="700" y="20" width="78" height="78" as="geometry"/>
        </mxCell>

        <mxCell id="az-sub-{subId}" value="Subscription: {name}" style="rounded=1;whiteSpace=wrap;html=1;fillColor=none;strokeColor=#0078D4;fontSize=14;fontStyle=1;fontColor=#0078D4;verticalAlign=top;align=left;spacingLeft=10;spacingTop=5;container=1;collapsible=0;dashed=0;" vertex="1" parent="1">
          <mxGeometry x="40" y="120" width="{width}" height="{height}" as="geometry"/>
        </mxCell>

        <mxCell id="az-rg-{rgName}" value="Resource Group: {name}" style="rounded=1;whiteSpace=wrap;html=1;fillColor=none;strokeColor=#A0A0A0;fontSize=13;fontStyle=0;fontColor=#333333;verticalAlign=top;align=left;spacingLeft=10;spacingTop=5;container=1;collapsible=0;dashed=1;" vertex="1" parent="az-sub-{subId}">
          <mxGeometry x="20" y="40" width="{width}" height="{height}" as="geometry"/>
        </mxCell>

        <mxCell id="az-vnet-{vnetName}" value="VNet: {name} ({addressSpace})" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#E6F2FA;strokeColor=#0078D4;fontSize=13;fontStyle=1;fontColor=#0078D4;verticalAlign=top;align=left;spacingLeft=10;spacingTop=5;container=1;collapsible=0;dashed=0;" vertex="1" parent="az-rg-{rgName}">
          <mxGeometry x="20" y="40" width="{width}" height="{height}" as="geometry"/>
        </mxCell>

        <mxCell id="az-subnet-{subnetName}" value="Subnet: {name} ({addressPrefix})" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#F2F2F2;strokeColor=#A0A0A0;fontSize=12;fontStyle=0;fontColor=#333333;verticalAlign=top;align=left;spacingLeft=10;spacingTop=5;container=1;collapsible=0;dashed=0;" vertex="1" parent="az-vnet-{vnetName}">
          <mxGeometry x="20" y="50" width="400" height="250" as="geometry"/>
        </mxCell>

        <mxCell id="az-vm-{vmName}" value="{vmName}&#xa;{vmSize}&#xa;{privateIp}" style="aspect=fixed;html=1;points=[];align=center;image;fontSize=12;image=img/lib/azure2/compute/Virtual_Machines.svg;verticalLabelPosition=bottom;verticalAlign=top;" vertex="1" parent="az-subnet-{subnetName}">
          <mxGeometry x="30" y="50" width="50" height="50" as="geometry"/>
        </mxCell>

        <mxCell id="az-sql-{serverName}" value="{serverName}&#xa;{sku}" style="aspect=fixed;html=1;points=[];align=center;image;fontSize=12;image=img/lib/azure2/databases/SQL_Database.svg;verticalLabelPosition=bottom;verticalAlign=top;" vertex="1" parent="az-subnet-{subnetName}">
          <mxGeometry x="180" y="50" width="50" height="50" as="geometry"/>
        </mxCell>

        <mxCell id="az-lb-{lbName}" value="LB: {name}" style="aspect=fixed;html=1;points=[];align=center;image;fontSize=12;image=img/lib/azure2/networking/Load_Balancers.svg;verticalLabelPosition=bottom;verticalAlign=top;" vertex="1" parent="az-subnet-{subnetName}">
          <mxGeometry x="30" y="150" width="50" height="50" as="geometry"/>
        </mxCell>

        <mxCell id="az-func-{funcName}" value="{funcName}" style="aspect=fixed;html=1;points=[];align=center;image;fontSize=12;image=img/lib/azure2/iot/Function_Apps.svg;verticalLabelPosition=bottom;verticalAlign=top;" vertex="1" parent="1">
          <mxGeometry x="40" y="1100" width="50" height="50" as="geometry"/>
        </mxCell>

        <mxCell id="az-storage-{accountName}" value="{accountName}" style="aspect=fixed;html=1;points=[];align=center;image;fontSize=12;image=img/lib/azure2/storage/Storage_Accounts.svg;verticalLabelPosition=bottom;verticalAlign=top;" vertex="1" parent="1">
          <mxGeometry x="200" y="1100" width="50" height="50" as="geometry"/>
        </mxCell>

        <mxCell id="az-kv-{kvName}" value="{kvName}" style="aspect=fixed;html=1;points=[];align=center;image;fontSize=12;image=img/lib/azure2/security/Key_Vaults.svg;verticalLabelPosition=bottom;verticalAlign=top;" vertex="1" parent="az-subnet-{subnetName}">
          <mxGeometry x="330" y="50" width="50" height="50" as="geometry"/>
        </mxCell>

        <mxCell id="edge-{id}" style="edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jetSize=auto;html=1;strokeColor=#333333;strokeWidth=1.5;entryX=0.5;entryY=0;exitX=0.5;exitY=1;" edge="1" source="{sourceId}" target="{targetId}" parent="1">
          <mxGeometry relative="1" as="geometry"/>
        </mxCell>

      </root>
    </mxGraphModel>
  </diagram>
</mxfile>
```

**draw.io XML Template — GCP:**

```xml
<?xml version="1.0" encoding="UTF-8"?>
<mxfile host="app.diagrams.net" modified="{timestamp}" type="device">
  <diagram id="infra-{date}" name="Infrastructure">
    <mxGraphModel dx="1600" dy="900" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="2400" pageHeight="1600" math="0" shadow="0">
      <root>
        <mxCell id="0"/>
        <mxCell id="1" parent="0"/>

        <mxCell id="internet" value="Internet" style="sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=none;fillColor=#8C4FFF;strokeColor=#ffffff;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;pointerEvents=1;shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.internet;" vertex="1" parent="1">
          <mxGeometry x="700" y="20" width="78" height="78" as="geometry"/>
        </mxCell>

        <mxCell id="gcp-project-{projectId}" value="Project: {name}" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#F3F6FC;strokeColor=#4285F4;fontSize=14;fontStyle=1;fontColor=#4285F4;verticalAlign=top;align=left;spacingLeft=10;spacingTop=5;container=1;collapsible=0;dashed=0;" vertex="1" parent="1">
          <mxGeometry x="40" y="120" width="{width}" height="{height}" as="geometry"/>
        </mxCell>

        <mxCell id="gcp-vpc-{networkName}" value="VPC: {name}" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#E8F0FE;strokeColor=#4285F4;fontSize=13;fontStyle=1;fontColor=#4285F4;verticalAlign=top;align=left;spacingLeft=10;spacingTop=5;container=1;collapsible=0;dashed=0;" vertex="1" parent="gcp-project-{projectId}">
          <mxGeometry x="20" y="40" width="{width}" height="{height}" as="geometry"/>
        </mxCell>

        <mxCell id="gcp-subnet-{subnetName}" value="Subnet: {name} ({ipCidrRange} / {region})" style="rounded=0;whiteSpace=wrap;html=1;fillColor=#F1F3F4;strokeColor=#BDC1C6;fontSize=12;fontStyle=0;fontColor=#3C4043;verticalAlign=top;align=left;spacingLeft=10;spacingTop=5;container=1;collapsible=0;dashed=0;" vertex="1" parent="gcp-vpc-{networkName}">
          <mxGeometry x="20" y="50" width="400" height="250" as="geometry"/>
        </mxCell>

        <mxCell id="gcp-gce-{instanceName}" value="{name}&#xa;{machineType}&#xa;{internalIp}" style="sketch=0;fillColor=#5184F3;strokeColor=none;fontColor=#232F3E;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.compute_engine;" vertex="1" parent="gcp-subnet-{subnetName}">
          <mxGeometry x="30" y="50" width="50" height="42" as="geometry"/>
        </mxCell>

        <mxCell id="gcp-sql-{instanceName}" value="{name}&#xa;{databaseVersion}" style="sketch=0;fillColor=#5184F3;strokeColor=none;fontColor=#232F3E;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_sql;" vertex="1" parent="gcp-subnet-{subnetName}">
          <mxGeometry x="180" y="50" width="50" height="42" as="geometry"/>
        </mxCell>

        <mxCell id="gcp-lb-{lbName}" value="LB: {name}" style="sketch=0;fillColor=#5184F3;strokeColor=none;fontColor=#232F3E;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_load_balancing;" vertex="1" parent="gcp-subnet-{subnetName}">
          <mxGeometry x="30" y="150" width="50" height="42" as="geometry"/>
        </mxCell>

        <mxCell id="gcp-func-{functionName}" value="{functionName}" style="sketch=0;fillColor=#5184F3;strokeColor=none;fontColor=#232F3E;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_functions;" vertex="1" parent="1">
          <mxGeometry x="40" y="1100" width="50" height="42" as="geometry"/>
        </mxCell>

        <mxCell id="gcp-gcs-{bucketName}" value="{bucketName}" style="sketch=0;fillColor=#5184F3;strokeColor=none;fontColor=#232F3E;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_storage;" vertex="1" parent="1">
          <mxGeometry x="200" y="1100" width="50" height="42" as="geometry"/>
        </mxCell>

        <mxCell id="gcp-nat-{natName}" value="Cloud NAT&#xa;{name}" style="sketch=0;fillColor=#5184F3;strokeColor=none;fontColor=#232F3E;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=12;fontStyle=0;aspect=fixed;shape=mxgraph.gcp2.hexIcon;prIcon=mxgraph.gcp2.cloud_nat;" vertex="1" parent="gcp-subnet-{subnetName}">
          <mxGeometry x="330" y="50" width="50" height="42" as="geometry"/>
        </mxCell>

        <mxCell id="edge-{id}" style="edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jetSize=auto;html=1;strokeColor=#333333;strokeWidth=1.5;entryX=0.5;entryY=0;exitX=0.5;exitY=1;" edge="1" source="{sourceId}" target="{targetId}" parent="1">
          <mxGeometry relative="1" as="geometry"/>
        </mxCell>

      </root>
    </mxGraphModel>
  </diagram>
</mxfile>
```

**ID Scheme:** Use provider-prefixed IDs to avoid collisions across multi-cloud:
- AWS: `aws-vpc-{vpcId}`, `aws-ec2-{instanceId}`, `aws-rds-{dbId}`, `aws-alb-{albId}`, etc.
- Azure: `az-vnet-{vnetName}`, `az-vm-{vmName}`, `az-sql-{serverName}`, `az-lb-{lbName}`, etc.
- GCP: `gcp-vpc-{networkName}`, `gcp-gce-{instanceName}`, `gcp-sql-{instanceName}`, `gcp-lb-{lbName}`, etc.

**Connection Rules (only draw connections that exist in the data):**
1. Internet → Internet Gateway / Front Door / Cloud Load Balancer (if public entry point exists)
2. Internet Gateway → ALB/NLB (if ALB is in public subnet)
3. ALB/LB/Cloud LB → instances (via target group / backend pool / backend service)
4. Instances → databases (if in same VPC/VNet/VPC Network and security rules allow)
5. Instances → cache (ElastiCache / Redis Cache / Memorystore)
6. Public Subnet → NAT Gateway / Cloud NAT
7. NAT Gateway → Internet Gateway (implied route)
8. API Gateway → Lambda / Functions / Cloud Functions (via integration)
9. Functions → databases (if VPC-connected or via VPC endpoint / private endpoint / VPC connector)
10. VPC Peering / VNet Peering / VPC Network Peering connections

#### 4b. Mermaid Diagram (text fallback)

Generate a Mermaid `graph TB` diagram as a simpler text-based alternative:

```mermaid
graph TB
    Internet((Internet))

    subgraph AWS["☁️ AWS — us-east-1"]
        subgraph VPC_prod["VPC: prod-vpc (10.0.0.0/16)"]
            subgraph Public["Public Subnet (10.0.1.0/24)"]
                ALB[/"ALB: prod-alb"\]
                NAT[\"NAT Gateway"/]
            end
            subgraph Private["Private Subnet (10.0.2.0/24)"]
                EC2_1["EC2: web-1<br/>t3.medium<br/>10.0.2.10"]
                EC2_2["EC2: web-2<br/>t3.medium<br/>10.0.2.11"]
            end
            subgraph Data["Data Subnet (10.0.3.0/24)"]
                RDS[("RDS: prod-db<br/>db.r5.large<br/>PostgreSQL 15")]
                Redis["ElastiCache<br/>cache.t3.micro"]
            end
        end
        S3[("S3: prod-assets")]
        Lambda{{"λ image-resize<br/>python3.12"}}
    end

    Internet --> ALB
    ALB --> EC2_1 & EC2_2
    EC2_1 & EC2_2 --> RDS
    EC2_1 & EC2_2 --> Redis
    EC2_1 --> S3
    Lambda --> S3

    classDef vpc fill:#dae8fc,stroke:#6c8ebf,stroke-width:2px
    classDef pubsub fill:#fff2cc,stroke:#d6b656
    classDef privsub fill:#d5e8d4,stroke:#82b366
    classDef compute fill:#f8cecc,stroke:#b85450
    classDef database fill:#e1d5e7,stroke:#9673a6
    classDef storage fill:#d5e8d4,stroke:#82b366
    classDef serverless fill:#fff2cc,stroke:#d6b656
```

Use Mermaid node shapes to indicate resource types:
- `[" "]` rectangle = compute
- `(" ")` rounded = VPC/network
- `[/" "\]` parallelogram = load balancer
- `{" "}` rhombus = decision/gateway
- `{{ }}` hexagon = serverless
- `[(" ")]` cylinder = database/storage

**Azure Mermaid Example:**

```mermaid
graph TB
    Internet((Internet))

    subgraph Azure["Azure — westeurope"]
        subgraph VNet_main["VNet: main-vnet (172.16.0.0/16)"]
            subgraph SubnetFE["Frontend Subnet (172.16.1.0/24)"]
                AppGW[/"App Gateway: prod-gw"\]
            end
            subgraph SubnetBE["Backend Subnet (172.16.2.0/24)"]
                VM1["VM: web-1<br/>Standard_D4s_v3<br/>172.16.2.10"]
                VM2["VM: web-2<br/>Standard_D4s_v3<br/>172.16.2.11"]
                AKS["AKS: prod-cluster<br/>3 nodes"]
            end
            subgraph SubnetDB["Data Subnet (172.16.3.0/24)"]
                SQL[("Azure SQL<br/>prod-server<br/>GP_Gen5_4")]
                Redis["Redis Cache<br/>Premium P1"]
            end
        end
        Storage[("Storage: prodassets")]
        Func{{"Function: image-processor"}}
    end

    Internet --> AppGW
    AppGW --> VM1 & VM2
    AppGW --> AKS
    VM1 & VM2 --> SQL
    AKS --> SQL
    AKS --> Redis
    Func --> Storage
```

**GCP Mermaid Example:**

```mermaid
graph TB
    Internet((Internet))

    subgraph GCP["GCP — us-central1"]
        subgraph VPC_default["VPC: default"]
            subgraph SubnetUS["Subnet: default (10.128.0.0/20)"]
                GCE1["GCE: app-1<br/>e2-standard-4<br/>10.128.0.2"]
                GCE2["GCE: app-2<br/>e2-standard-4<br/>10.128.0.3"]
                GKE["GKE: prod-cluster<br/>3 nodes"]
            end
            subgraph SubnetDB2["Subnet: db (10.129.0.0/20)"]
                CloudSQL[("Cloud SQL<br/>prod-db<br/>PostgreSQL 15")]
                Memorystore["Memorystore<br/>Redis 7.0"]
            end
        end
        LB[/"Cloud LB: prod-lb"\]
        GCS[("GCS: prod-assets")]
        CloudFunc{{"Cloud Function: resize-img"}}
    end

    Internet --> LB
    LB --> GCE1 & GCE2
    LB --> GKE
    GCE1 & GCE2 --> CloudSQL
    GKE --> CloudSQL
    GKE --> Memorystore
    CloudFunc --> GCS
```

### Step 5: Output

Save files:
- draw.io: `{output_folder}/infra-diagram-{date}.drawio`
- Mermaid: `{output_folder}/infra-diagram-{date}.mmd`
- Inventory: `{output_folder}/infra-inventory-{date}.md`

Present inline:
1. Resource inventory summary table
2. Mermaid diagram (viewable in any markdown renderer)
3. File paths for draw.io and Mermaid files

## Output Format

```
INFRASTRUCTURE SCAN REPORT
============================
Date: [date]
Providers: [list]
Regions: [list]
Scan Duration: [time]

RESOURCE INVENTORY:
| Provider | Resource Type        | Count | Details                          |
|----------|---------------------|-------|----------------------------------|
| AWS      | VPC                 | 2     | prod-vpc, dev-vpc                |
| AWS      | Subnet              | 6     | 3 public, 3 private              |
| AWS      | EC2 Instance        | 8     | 3 running, 5 stopped             |
| AWS      | RDS Instance        | 2     | PostgreSQL, MySQL                 |
| AWS      | S3 Bucket           | 12    | 3 public, 9 private              |
| AWS      | Load Balancer       | 3     | 2 ALB, 1 NLB                    |
| AWS      | Lambda Function     | 15    | 8 Python, 7 Node.js             |
| AWS      | Security Group      | 12    | 2 with 0.0.0.0/0 ingress ⚠️     |
| AWS      | NAT Gateway         | 2     |                                  |
| AWS      | Internet Gateway    | 2     |                                  |
| Azure    | VNet                | 1     | main-vnet                        |
| Azure    | VM                  | 4     | 2 running, 2 deallocated         |
| ...      | ...                 | ...   | ...                              |

TOTAL RESOURCES: [count] across [provider_count] providers

NETWORK TOPOLOGY:
| VPC/VNet         | Provider | CIDR           | Subnets | Peerings |
|------------------|----------|----------------|---------|----------|
| prod-vpc         | AWS      | 10.0.0.0/16    | 4       | 1        |
| dev-vpc          | AWS      | 10.1.0.0/16    | 2       | 1        |
| main-vnet        | Azure    | 172.16.0.0/16  | 3       | 0        |

SECURITY OBSERVATIONS (15 automated checks):
| # | Observation                              | Severity | Resource              | Remediation |
|---|------------------------------------------|----------|-----------------------|-------------|
| 1 | Security group allows 0.0.0.0/0 on 22   | CRITICAL | sg-abc123             | Restrict source CIDR |
| 2 | S3 bucket has public access              | HIGH     | prod-public-assets    | Enable public access block |
| 3 | RDS instance is publicly accessible      | CRITICAL | prod-db               | Disable public accessibility |

DIAGRAM FILES:
- draw.io: {output_folder}/infra-diagram-{date}.drawio
  → Open with https://app.diagrams.net or draw.io desktop
- Mermaid: {output_folder}/infra-diagram-{date}.mmd
  → Viewable in GitHub, VS Code, or any Mermaid renderer

MERMAID DIAGRAM:
[inline mermaid diagram]
```

## Security Observation Checks (15 Automated)

During resource discovery, automatically detect and flag these security issues:

| # | Check | Severity | Detection Logic |
|---|-------|----------|----------------|
| 1 | Security group allows 0.0.0.0/0 on SSH (22) | CRITICAL | Inbound rule with `0.0.0.0/0` on port 22 |
| 2 | Security group allows 0.0.0.0/0 on RDP (3389) | CRITICAL | Inbound rule with `0.0.0.0/0` on port 3389 |
| 3 | Security group allows 0.0.0.0/0 on all ports | CRITICAL | Inbound rule with `0.0.0.0/0` and port range `0-65535` |
| 4 | S3/GCS/Blob bucket has public access | HIGH | Public access block disabled or `allUsers` IAM binding |
| 5 | RDS/Cloud SQL instance is publicly accessible | CRITICAL | `PubliclyAccessible=true` or authorized network `0.0.0.0/0` |
| 6 | Unencrypted RDS/Cloud SQL instance | HIGH | `StorageEncrypted=false` or no customer-managed key |
| 7 | Database with public network access enabled | HIGH | Azure SQL `publicNetworkAccess=Enabled` |
| 8 | Load balancer without WAF | MEDIUM | ALB/App Gateway without associated WAF ACL |
| 9 | Default VPC in use | MEDIUM | Resources running in `vpc-*` with `isDefault=true` |
| 10 | Unrestricted egress (0.0.0.0/0 outbound) | MEDIUM | SG/NSG/firewall with unrestricted outbound on all ports |
| 11 | Containers running as root/privileged | HIGH | ECS/AKS/GKE pod with `privileged=true` or `runAsUser=0` |
| 12 | Orphaned EBS volumes / unattached disks | MEDIUM | Volumes with `State=available` and no attachment |
| 13 | Missing VPC Flow Logs | MEDIUM | VPC/VNet without flow logs enabled |
| 14 | S3/GCS buckets without versioning | MEDIUM | `VersioningConfiguration.Status != Enabled` |
| 15 | Lambda/Functions with admin-level IAM roles | HIGH | Execution role with `*:*` or `AdministratorAccess` policy |

**CHECKPOINT 2:** Present security observations:
> "Found N security issues (X critical, Y high, Z medium). Annotate these on the diagram, or generate clean diagram?"

## Guidelines

- **Official icons only**: Always use official provider icon libraries (`mxgraph.aws4.*`, `img/lib/azure2/*`, `mxgraph.gcp2.*`). Never use generic shapes (rectangles, cylinders, hexagons, ellipses, triangles, parallelograms) for cloud resources.
- **Provider-native grouping**: Use AWS group shapes (`group_vpc`, `group_public_subnet`, `group_private_subnet`), Azure swimlane containers, and GCP styled containers — not plain colored rectangles.
- **aspect=fixed on all icons**: Every icon cell must include `aspect=fixed` to prevent stretching.
- NEVER include sensitive data in diagrams (no passwords, tokens, secret ARNs, access keys)
- Include IP addresses and instance types as metadata labels below icons (`verticalLabelPosition=bottom`)
- Group resources by VPC/VNet first, then by subnet/availability zone
- Show ONLY real connections that exist in the data — do not guess or assume relationships
- Resources without a VPC (S3, CloudFront, Lambda without VPC config) go outside VPC containers
- Use consistent positioning: Internet at top → public subnets → private subnets → databases at bottom
- The draw.io XML must be valid and directly openable in draw.io desktop or web app without needing additional shape library downloads
- Validate XML structure: every `<mxCell>` must have a unique `id`, every container child must reference correct `parent`
- If scanning multiple providers, each gets its own top-level cloud container with the Internet node shared above all
- Run all 15 security observation checks during discovery and include findings in the report
- If a region has no resources, skip it silently
- For large infrastructures (>50 resources), consider generating multiple diagram pages grouped by VPC/VNet

## Follow-Up Suggestions

After completing the scan, suggest these next steps:

| Suggestion | Command |
|------------|---------|
| Run a security audit on findings | `/rot-balance:security-audit` |
| Check GDPR compliance | `/rot-balance:gdpr-audit` |
| Rotate stale credentials found | `/rot-balance:key-rotation` |
| Run cloud security audit | `/rot-balance:cloud-security-audit` |
