variable "enable_preview_square_webhook" {
  description = "Expose the signed Square Sandbox webhook through the existing Preview Vercel relay."
  type        = bool
  default     = false
}

locals {
  square_webhook_path = "/api/payments/square/webhook"
}

resource "aws_lambda_permission" "square_webhook" {
  count         = var.enable_preview_square_webhook ? 1 : 0
  statement_id  = "AllowSquareSandboxWebhookRoute"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.kredal_webhook[0].function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.http.execution_arn}/$default/POST${local.square_webhook_path}"

  lifecycle {
    precondition {
      condition     = local.kredal_webhook_enabled && var.preview_merchant_checkout_relay_secret_arn != null
      error_message = "Square requires the existing Preview webhook Lambda and Vercel relay credential."
    }
  }
}

resource "aws_apigatewayv2_route" "square_webhook" {
  count              = var.enable_preview_square_webhook ? 1 : 0
  api_id             = aws_apigatewayv2_api.http.id
  route_key          = "POST ${local.square_webhook_path}"
  authorization_type = "NONE"
  target             = "integrations/${aws_apigatewayv2_integration.kredal_webhook[0].id}"

  depends_on = [aws_lambda_permission.square_webhook]
}

output "square_preview_webhook_url" {
  description = "Set this exact URL in the Square Sandbox subscription and SQUARE_SANDBOX_WEBHOOK_NOTIFICATION_URL on Vercel Preview."
  value       = var.enable_preview_square_webhook ? "${aws_apigatewayv2_api.http.api_endpoint}${local.square_webhook_path}" : null
}
