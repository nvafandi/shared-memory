# Memory Graph UI - Nginx static server
FROM nginx:alpine

COPY ui/ /usr/share/nginx/html/
COPY ui/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
