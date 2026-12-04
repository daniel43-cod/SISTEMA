# ETAPA 1: COMPILACIÓN
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build

WORKDIR /src

# Copiar archivos del backend
COPY . .

# Restaurar dependencias
RUN dotnet restore API_SISTEMA/API_SISTEMA.csproj

# Compilar y publicar la API.
# ImageSharp exige su licencia al compilar. Se monta como secreto: solo existe durante este paso
# y no queda guardada en ninguna capa de la imagen.
RUN --mount=type=secret,id=sixlabors_lic,target=/src/API_SISTEMA/sixlabors.lic,required=true \
    dotnet publish API_SISTEMA/API_SISTEMA.csproj -c Release -o /app/publish --no-restore

# ETAPA 2: EJECUCIÓN
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final

WORKDIR /app

# Fuente para dibujar los comprobantes de WhatsApp (ComprobanteImagen busca Arial, DejaVu Sans o Liberation Sans).
# La imagen base no trae ninguna fuente instalada.
RUN apt-get update \
    && apt-get install -y --no-install-recommends fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

COPY --from=build /app/publish .

ENV ASPNETCORE_URLS=http://+:8080

EXPOSE 8080

RUN mkdir -p /app/wwwroot/uploads && chown -R $APP_UID:$APP_UID /app/wwwroot/uploads
USER $APP_UID

ENTRYPOINT ["dotnet", "API_SISTEMA.dll"]